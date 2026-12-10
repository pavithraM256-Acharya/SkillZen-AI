const STORAGE_KEYS = {
  chat: 'skillzen_chat',
  reminderSettings: 'skillzen_reminder_settings',
};

const emptyProfile = {
  name: '',
  email: '',
  college: '',
  degree: '',
  department: '',
  semester: '',
  skills: [],
  interests: [],
  goal: '',
  time: ''
};
let currentProfile = { ...emptyProfile };

function getStoredData(key, fallback = []) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (error) {
    console.warn(`Could not read ${key} from localStorage`, error);
    return fallback;
  }
}

function saveStoredData(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.error(`Could not save ${key} to localStorage`, error);
    showToast('Could not save data in this browser.');
    return false;
  }
}

function escapeHtml(value) {
  const element = document.createElement('div');
  element.textContent = value == null ? '' : String(value);
  return element.innerHTML;
}

function todayString() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function getProfile() {
  return currentProfile;
}

function getInitials(name) {
  const initials = (name || 'Student').trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('');
  return initials.toUpperCase();
}

function showToast(message, type = 'success') {
  let toast = document.getElementById('toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'toast';
    toast.className = 'toast';
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.dataset.type = type;
  toast.classList.add('show');
  clearTimeout(showToast.timeoutId);
  showToast.timeoutId = setTimeout(() => toast.classList.remove('show'), 2200);
}

async function apiRequest(path, method = 'GET', payload) {
  if (!window.SkillZenAuth?.apiRequest) {
    throw new Error('The SkillZen API client is unavailable. Please refresh the page.');
  }
  const result = await window.SkillZenAuth.apiRequest(path, method, payload);
  if (!result.ok) throw new Error(result.error);
  return result.payload?.data;
}

function setApiStatus(target, message, state = 'info') {
  if (!target) return;
  let status = target.dataset.apiStatusId
    ? document.getElementById(target.dataset.apiStatusId)
    : null;
  if (!status) {
    status = document.createElement('p');
    status.className = 'api-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    status.id = `${target.id}-api-status`;
    target.dataset.apiStatusId = status.id;
    target.before(status);
  }
  status.textContent = message;
  status.dataset.state = state;
  status.hidden = !message;
}

function formatEnum(value) {
  return String(value || '').replace(/_/g, ' ').replace(/\b\w/g, character => character.toUpperCase());
}

const DEFAULT_REMINDER_SETTINGS = {
  enabled: true,
  upcoming: true,
  incomplete: true,
  overdue: true,
  study: true
};
let notificationRecords = [];
let unreadNotificationRecords = [];
let activeNotificationStudentId = null;
let sessionNotificationCheckPending = false;
const NOTIFICATION_POPUP_SESSION_KEY = 'skillzen_notification_popup_seen';
const NOTIFICATION_SETTINGS = {
  upcoming_deadline: 'upcoming',
  incomplete_task: 'incomplete',
  overdue_task: 'overdue',
  study_session: 'study'
};

function getReminderSettings() {
  const stored = getStoredData(STORAGE_KEYS.reminderSettings, {});
  const saved = stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
  return Object.keys(DEFAULT_REMINDER_SETTINGS).reduce((settings, key) => {
    settings[key] = typeof saved[key] === 'boolean' ? saved[key] : DEFAULT_REMINDER_SETTINGS[key];
    return settings;
  }, {});
}

function updateNotificationPermissionStatus() {
  const status = document.getElementById('notification-permission-status');
  const button = document.getElementById('request-notification-permission');
  if (!status || !button) return;
  if (typeof window.Notification !== 'function') {
    status.textContent = 'Browser alerts are not supported here.';
    button.disabled = true;
    return;
  }
  if (typeof window.Notification.requestPermission !== 'function') {
    status.textContent = 'Browser alert permission cannot be requested here.';
    button.disabled = true;
    return;
  }
  const permission = window.Notification.permission;
  status.textContent = permission === 'granted'
    ? 'Browser alerts are allowed.'
    : permission === 'denied'
      ? 'Browser alerts are blocked in browser settings.'
      : 'Permission has not been requested.';
  button.disabled = permission !== 'default';
}

function renderSmartNotifications() {
  const settings = getReminderSettings();
  const visible = notificationRecords.filter(notification => (
    settings.enabled && settings[NOTIFICATION_SETTINGS[notification.type]]
  ));
  const unread = unreadNotificationRecords;
  const count = document.getElementById('notification-count');
  if (count) {
    count.textContent = unread.length > 9 ? '9+' : String(unread.length);
    count.hidden = unread.length === 0;
    count.setAttribute('aria-label', `${unread.length} unread notifications`);
  }

  const list = document.getElementById('notification-list');
  if (list) {
    list.innerHTML = visible.length ? visible.map(notification => {
      const kind = NOTIFICATION_SETTINGS[notification.type];
      const href = notification.related_task_id ? 'tasks.html'
        : notification.related_study_plan_id ? 'planner.html' : 'index.html';
      return `
        <div class="notification-item notification-${kind} ${notification.is_read ? 'is-read' : ''}" data-notification-id="${notification.id}">
          <span class="notification-dot" aria-hidden="true"></span>
          <a class="notification-copy" href="${href}">
            <strong>${escapeHtml(notification.title)}</strong>
            <span>${escapeHtml(notification.message)}</span>
          </a>
          ${notification.is_read ? '<span class="notification-read-label">Read</span>' : '<button class="btn btn-secondary notification-read" type="button" data-action="mark-read">Mark read</button>'}
        </div>
      `;
    }).join('') : `<div class="notification-empty">${settings.enabled ? 'You’re all caught up. No active reminders.' : 'Reminders are turned off. You can enable them below.'}</div>`;
  }

  const markAllButton = document.getElementById('notification-mark-all');
  if (markAllButton) markAllButton.hidden = unread.length === 0;
}

function notificationPopupWasChecked(studentId) {
  try {
    return sessionStorage.getItem(`${NOTIFICATION_POPUP_SESSION_KEY}:${studentId}`) === '1';
  } catch (_error) {
    return window.notificationPopupCheckedFor === String(studentId);
  }
}

function markNotificationPopupChecked(studentId) {
  try {
    sessionStorage.setItem(`${NOTIFICATION_POPUP_SESSION_KEY}:${studentId}`, '1');
  } catch (_error) {
    window.notificationPopupCheckedFor = String(studentId);
  }
}

function showUnreadNotificationPopup(notifications, studentId) {
  if (!studentId || notificationPopupWasChecked(studentId)) return;
  markNotificationPopupChecked(studentId);
  if (!notifications.length) return;

  document.getElementById('notification-session-popup')?.remove();
  const popup = document.createElement('section');
  popup.id = 'notification-session-popup';
  popup.className = 'notification-session-popup';
  popup.setAttribute('role', 'region');
  popup.setAttribute('aria-labelledby', 'notification-session-heading');
  const recent = notifications.slice(0, 3);
  const additionalCount = notifications.length - recent.length;
  popup.innerHTML = `
    <header class="notification-session-header">
      <div>
        <span class="notification-session-kicker">Your updates</span>
        <h2 id="notification-session-heading">You have new notifications</h2>
      </div>
      <button class="notification-session-close" type="button" aria-label="Dismiss notifications">×</button>
    </header>
    <div class="notification-session-list">
      ${recent.map(notification => {
        const createdAt = notification.created_at ? String(notification.created_at) : '';
        const parsedDate = createdAt ? new Date(createdAt) : null;
        const validDate = parsedDate && !Number.isNaN(parsedDate.getTime());
        return `
          <article class="notification-session-item">
            <span class="notification-session-dot" aria-hidden="true"></span>
            <div>
              <strong>${escapeHtml(notification.title)}</strong>
              <p>${escapeHtml(notification.message)}</p>
              ${validDate ? `<time datetime="${escapeHtml(createdAt)}">${escapeHtml(parsedDate.toLocaleString())}</time>` : ''}
            </div>
          </article>
        `;
      }).join('')}
    </div>
    ${additionalCount > 0 ? `<p class="notification-session-more">And ${additionalCount} more ${additionalCount === 1 ? 'notification' : 'notifications'}.</p>` : ''}
    <a class="notification-session-view-all" href="index.html#notifications">View All</a>
  `;
  document.body.appendChild(popup);
  popup.querySelector('.notification-session-close').addEventListener('click', () => popup.remove());
  popup.querySelector('.notification-session-view-all').addEventListener('click', event => {
    if ((window.location.pathname.split('/').pop() || 'index.html') !== 'index.html') return;
    event.preventDefault();
    event.stopPropagation();
    popup.remove();
    const panel = document.getElementById('notification-panel');
    const toggle = document.getElementById('notification-toggle');
    if (panel && toggle) {
      panel.hidden = false;
      toggle.setAttribute('aria-expanded', 'true');
      panel.setAttribute('tabindex', '-1');
      panel.focus();
    }
  });
}

async function refreshSmartNotifications(generate = false, showSessionPopup = false) {
  const list = document.getElementById('notification-list');
  if (list) setApiStatus(list, 'Loading notifications...', 'loading');
  try {
    if (generate) await apiRequest('/api/notifications/generate-reminders', 'POST', {});
    const [allNotifications, unreadNotifications] = await Promise.all([
      apiRequest('/api/notifications?limit=100'),
      apiRequest('/api/notifications?limit=100&unread_only=true')
    ]);
    if (!Array.isArray(allNotifications) || !Array.isArray(unreadNotifications)) {
      throw new Error('The notifications service returned invalid data.');
    }
    notificationRecords = allNotifications;
    unreadNotificationRecords = unreadNotifications;
    renderSmartNotifications();
    if (showSessionPopup || sessionNotificationCheckPending) {
      showUnreadNotificationPopup(unreadNotificationRecords, activeNotificationStudentId);
      sessionNotificationCheckPending = false;
    }
    if (list) setApiStatus(list, '');
  } catch (error) {
    if (list) setApiStatus(list, error.message || 'Could not load notifications.', 'error');
  }
}

function initSmartNotifications() {
  const toggle = document.getElementById('notification-toggle');
  const panel = document.getElementById('notification-panel');
  if (toggle && panel) {
    const closePanel = () => {
      panel.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
    };
    toggle.addEventListener('click', () => {
      panel.hidden = !panel.hidden;
      toggle.setAttribute('aria-expanded', String(!panel.hidden));
    });
    panel.querySelector('.notification-close')?.addEventListener('click', closePanel);
    document.addEventListener('click', event => {
      if (!panel.hidden && !event.target.closest('.notification-wrap')) closePanel();
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !panel.hidden) {
        closePanel();
        toggle.focus();
      }
    });
    if (window.location.hash === '#notifications') {
      panel.hidden = false;
      toggle.setAttribute('aria-expanded', 'true');
    }
  }

  document.querySelectorAll('[data-reminder-setting]').forEach(input => {
    const setting = input.dataset.reminderSetting;
    input.checked = getReminderSettings()[setting];
    input.addEventListener('change', () => {
      const settings = getReminderSettings();
      settings[setting] = input.checked;
      saveStoredData(STORAGE_KEYS.reminderSettings, settings);
      renderSmartNotifications();
    });
  });

  document.getElementById('notification-list')?.addEventListener('click', async event => {
    const button = event.target.closest('[data-action="mark-read"]');
    if (!button) return;
    const item = button.closest('[data-notification-id]');
    if (!item) return;
    button.disabled = true;
    try {
      await apiRequest(`/api/notifications/${item.dataset.notificationId}`, 'PATCH', { is_read: true });
      notificationRecords = notificationRecords.map(notification => (
        String(notification.id) === item.dataset.notificationId
          ? { ...notification, is_read: true }
          : notification
      ));
      unreadNotificationRecords = unreadNotificationRecords.filter(notification => (
        String(notification.id) !== item.dataset.notificationId
      ));
      renderSmartNotifications();
      showToast('Notification marked as read.');
    } catch (error) {
      button.disabled = false;
      setApiStatus(document.getElementById('notification-list'), error.message || 'Could not update notification.', 'error');
      showToast(error.message || 'Could not update notification.', 'error');
    }
  });

  document.getElementById('notification-mark-all')?.addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await apiRequest('/api/notifications/read-all', 'PATCH', {});
      notificationRecords = notificationRecords.map(notification => ({ ...notification, is_read: true }));
      unreadNotificationRecords = [];
      renderSmartNotifications();
      showToast('All notifications marked as read.');
    } catch (error) {
      setApiStatus(document.getElementById('notification-list'), error.message || 'Could not mark notifications as read.', 'error');
      showToast(error.message || 'Could not mark notifications as read.', 'error');
    } finally {
      button.disabled = false;
    }
  });

  document.getElementById('request-notification-permission')?.addEventListener('click', () => {
    if (typeof window.Notification !== 'function' || typeof window.Notification.requestPermission !== 'function') {
      updateNotificationPermissionStatus();
      return;
    }
    window.Notification.requestPermission().then(permission => {
      updateNotificationPermissionStatus();
      showToast(permission === 'granted'
        ? 'Browser alerts enabled while this page is open.'
        : 'Browser alert permission was not granted.', permission === 'granted' ? 'success' : 'error');
    }).catch(error => {
      console.error('Could not request browser notification permission', error);
      showToast('Could not request browser alert permission.', 'error');
    });
  });

  updateNotificationPermissionStatus();
  const authReady = window.SkillZenAuth?.init();
  if (!authReady) return;
  authReady.then(user => {
    if (!user?.id) return;
    activeNotificationStudentId = user.id;
    sessionNotificationCheckPending = true;
    refreshSmartNotifications(true, true);
    window.setInterval(() => refreshSmartNotifications(), 60000);
  }).catch(error => {
    console.error('Could not establish authentication for notifications.', error);
    if (document.getElementById('notification-list')) {
      setApiStatus(document.getElementById('notification-list'), 'Could not verify your session to load notifications.', 'error');
    }
  });
}

function initSidebar() {
  initDirectNavigation();
}

function getSavedTheme() {
  try {
    return localStorage.getItem('skillzen_theme') === 'dark' ? 'dark' : 'light';
  } catch (_error) {
    return 'light';
  }
}

function applyTheme(theme) {
  const nextTheme = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = nextTheme;
  try {
    localStorage.setItem('skillzen_theme', nextTheme);
  } catch (_error) {
    // Theme persistence is optional if browser storage is unavailable.
  }
  document.querySelectorAll('.theme-toggle').forEach(button => {
    const isDark = nextTheme === 'dark';
    button.setAttribute('aria-pressed', String(isDark));
    button.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
    button.title = isDark ? 'Switch to light mode' : 'Switch to dark mode';
    button.innerHTML = isDark ? '<span aria-hidden="true">☀</span><span>Light</span>' : '<span aria-hidden="true">☾</span><span>Dark</span>';
  });
}

function initThemeControl() {
  const topbarActions = document.querySelector('.premium-topbar .topbar-actions');
  if (!topbarActions) return;
  let button = topbarActions.querySelector('.theme-toggle');
  if (!button) {
    button = document.createElement('button');
    button.type = 'button';
    button.className = 'theme-toggle';
    topbarActions.prepend(button);
  }
  applyTheme(getSavedTheme());
  button.addEventListener('click', () => {
    applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  });
}

function initDirectNavigation() {
  const topbar = document.querySelector('.topbar');
  const sidebar = document.querySelector('.sidebar');
  if (!topbar || document.querySelector('.premium-top-nav')) return;
  if (sidebar) sidebar.remove();

  const fileName = window.location.pathname.split('/').pop() || 'index.html';
  const items = [
    ['Dashboard', 'index.html', '⌂'],
    ['Tasks', 'tasks.html', '✓'],
    ['Study Planner', 'planner.html', '▦'],
    ['Skills', 'skills.html', '◆'],
    ['Internships', 'internships.html', '▣'],
    ['Placement', 'placement.html', '◎'],
    ['Profile', 'profile.html', '◉'],
    ['Analytics', 'analytics.html', '↗'],
    ['AI Career Guidance', 'assistant.html', '✦']
  ];

  topbar.classList.add('premium-topbar');
  topbar.querySelectorAll('.search-wrap, .mobile-toggle').forEach(element => element.remove());

  const mobileButton = document.createElement('button');
  mobileButton.className = 'premium-mobile-toggle';
  mobileButton.type = 'button';
  mobileButton.setAttribute('aria-label', 'Open navigation');
  mobileButton.setAttribute('aria-expanded', 'false');
  mobileButton.innerHTML = '<span></span><span></span><span></span>';

  const brand = document.createElement('a');
  brand.className = 'premium-brand';
  brand.href = 'index.html';
  brand.setAttribute('aria-label', 'SkillZen AI dashboard');
  brand.innerHTML = '<span class="premium-brand-copy"><strong>SkillZen AI</strong><small>Learn smarter. Grow stronger.</small></span>';
  const brandSection = document.createElement('div');
  brandSection.className = 'header-brand-section';
  brandSection.append(mobileButton, brand);

  const nav = document.createElement('nav');
  nav.className = 'premium-top-nav';
  nav.setAttribute('aria-label', 'Primary navigation');
  nav.innerHTML = items.map(([label, href, icon]) => {
    const currentHash = window.location.hash || '';
    const active = label === 'Dashboard'
      ? fileName === 'index.html' && currentHash !== '#notifications'
      : href.split('#')[0] === fileName;
    return `
    <a href="${href}" class="${active ? 'active' : ''}">
      <span aria-hidden="true">${icon}</span>${escapeHtml(label)}
    </a>
  `}).join('');

  const actions = topbar.querySelector('.topbar-actions');
  const notificationButton = actions?.querySelector('.icon-button');
  if (notificationButton) {
    notificationButton.id = 'notification-toggle';
    notificationButton.setAttribute('type', 'button');
    notificationButton.setAttribute('aria-label', 'Notifications');
    notificationButton.setAttribute('aria-expanded', 'false');
    let countBadge = notificationButton.querySelector('.badge');
    if (!countBadge) {
      countBadge = document.createElement('span');
      countBadge.className = 'badge';
      notificationButton.appendChild(countBadge);
    }
    countBadge.id = 'notification-count';
    countBadge.textContent = '0';
    countBadge.hidden = true;
    if (!document.getElementById('notification-panel')) {
      notificationButton.addEventListener('click', () => {
        window.location.href = 'index.html#notifications';
      });
    }
  }
  const legacySearchContainer = Array.from(topbar.children).find(child => (
    child !== actions && child !== nav && child !== brandSection && !child.classList.contains('premium-brand')
  ));
  if (legacySearchContainer && !legacySearchContainer.querySelector('.notification-wrap, .profile-pill')) {
    legacySearchContainer.remove();
  }
  topbar.prepend(nav);
  topbar.prepend(brandSection);

  mobileButton.addEventListener('click', () => {
    const open = nav.classList.toggle('open');
    mobileButton.setAttribute('aria-expanded', String(open));
    mobileButton.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
  });
  nav.querySelectorAll('a').forEach(link => link.addEventListener('click', () => {
    nav.classList.remove('open');
    mobileButton.setAttribute('aria-expanded', 'false');
  }));
}

function activateNavigation() {
  const fileName = window.location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('.nav-item a').forEach(link => {
    const href = link.getAttribute('href');
    if (href === fileName || (fileName === '' && href === 'index.html')) link.classList.add('active');
  });
}

function updateGlobalProfile() {
  const profile = getProfile();
  const name = profile.name || 'Student';
  document.querySelectorAll('.profile-pill .meta strong').forEach(el => el.textContent = name);
  document.querySelectorAll('.profile-pill .avatar').forEach(el => el.textContent = getInitials(name));
}

function average(items, field) {
  if (!items.length) return 0;
  return Math.round(items.reduce((sum, item) => sum + (Number(item[field]) || 0), 0) / items.length);
}

async function renderDashboard() {
  const summaryGrid = document.getElementById('dashboard-summary');
  if (!summaryGrid) return;
  if (!document.getElementById('dashboard-quick-actions')) {
    summaryGrid.insertAdjacentHTML('beforebegin', `
      <section class="dashboard-quick-actions" id="dashboard-quick-actions" aria-label="Quick actions">
        <a href="tasks.html" class="quick-action"><span>＋</span><div><strong>Add Task</strong><small>Capture today’s priority</small></div></a>
        <a href="planner.html" class="quick-action"><span>▦</span><div><strong>Plan Study Session</strong><small>Build a focused schedule</small></div></a>
        <a href="skills.html" class="quick-action"><span>◆</span><div><strong>Explore Skills</strong><small>Grow your skill profile</small></div></a>
        <a href="internships.html" class="quick-action"><span>▣</span><div><strong>Find Internships</strong><small>Track applications</small></div></a>
        <a href="placement.html" class="quick-action"><span>◎</span><div><strong>Practice Placement</strong><small>Improve readiness</small></div></a>
        <a href="assistant.html" class="quick-action"><span>AI</span><div><strong>Ask AI Assistant</strong><small>Get personalized guidance</small></div></a>
      </section>
    `);
  }
  setApiStatus(summaryGrid, 'Loading your dashboard...', 'loading');

  try {
    const [stats, tasks, skills, plans, profile] = await Promise.all([
      apiRequest('/api/analytics/dashboard'),
      apiRequest('/api/tasks'),
      apiRequest('/api/skills'),
      apiRequest('/api/planner'),
      apiRequest('/api/profile')
    ]);
    const mappedTasks = tasks.map(task => ({
      ...task,
      date: task.due_date,
      completed: task.status === 'completed'
    }));
    const mappedPlans = plans.map(plan => ({
      ...plan,
      date: plan.study_date,
      duration: Number(plan.duration_hours),
      completed: plan.status === 'completed'
    }));

    const statMap = {
      totalTasks: stats.tasks.total,
      completedTasks: stats.tasks.completed,
      pendingTasks: stats.tasks.pending,
      studyHours: Number(Number(stats.study.completed_hours).toFixed(1)),
      skillsInProgress: stats.skills.total,
      internshipApps: stats.internships.total
    };
    document.querySelectorAll('[data-metric]').forEach(element => {
      if (statMap[element.dataset.metric] !== undefined) element.textContent = statMap[element.dataset.metric];
    });

    currentProfile = {
      ...currentProfile,
      name: profile.name || '',
      email: profile.email || '',
      goal: profile.career_goal || ''
    };
    updateGlobalProfile();
    const welcomeHeading = document.querySelector('.page-header h2');
    if (welcomeHeading && currentProfile.name) {
      welcomeHeading.textContent = `Welcome back, ${currentProfile.name}! Ready to grow today?`;
    }
    const welcomeCopy = document.querySelector('.page-header p');
    if (welcomeCopy && currentProfile.goal) {
      welcomeCopy.textContent = `Career goal: ${currentProfile.goal}`;
      welcomeCopy.className = 'dashboard-career-goal';
    }

    const today = todayString();
    const todaysTasks = mappedTasks.filter(task => task.date === today);
    const taskContainer = document.getElementById('today-task-list');
    if (taskContainer) {
      taskContainer.innerHTML = todaysTasks.length ? todaysTasks.map(task => `
        <div class="task-item ${task.completed ? 'done' : ''}">
          <span class="check" aria-hidden="true"></span>
          <div class="task-main">
            <h4>${escapeHtml(task.title)}</h4>
            <p>${escapeHtml(task.description || '')}</p>
            <div class="task-meta">
              <span>Today</span>
              <span class="priority-pill priority-${String(task.priority).toLowerCase()}">${escapeHtml(formatEnum(task.priority))}</span>
              <span>${task.completed ? 'Completed' : 'Pending'}</span>
            </div>
          </div>
        </div>
      `).join('') : '<div class="empty-state">No tasks scheduled for today.</div>';
    }

    const skillProgress = document.getElementById('skill-progress-overview');
    if (skillProgress) {
      skillProgress.innerHTML = skills.length ? skills.slice(0, 5).map(skill => `
        <div class="progress-item">
          <div class="progress-meta"><strong>${escapeHtml(skill.name)}</strong><span>${Number(skill.progress)}%</span></div>
          <div class="progress-bar"><span style="width:${Number(skill.progress)}%"></span></div>
        </div>
      `).join('') : '<div class="empty-state">No skills added yet.</div>';
    }
    const avgSkill = document.getElementById('avg-skill-score');
    if (avgSkill) avgSkill.textContent = `${stats.skills.average_progress}%`;

    const placementBox = document.getElementById('placement-progress');
    if (placementBox) {
      placementBox.innerHTML = `
        <div class="progress-item">
          <div class="progress-meta"><strong>Placement readiness</strong><span>${stats.placement.average_progress}%</span></div>
          <div class="progress-bar"><span style="width:${stats.placement.average_progress}%"></span></div>
        </div>
      `;
    }

    const chart = document.getElementById('weekly-chart');
    if (chart) {
      const now = new Date();
      const labels = [];
      const values = [];
      for (let offset = 6; offset >= 0; offset--) {
        const date = new Date(now);
        date.setDate(now.getDate() - offset);
        const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
        labels.push(date.toLocaleDateString('en-US', { weekday: 'short' }));
        values.push(mappedPlans.filter(plan => plan.completed && plan.date === key)
          .reduce((sum, plan) => sum + (Number(plan.duration) || 0), 0));
      }
      const max = Math.max(...values, 1);
      chart.innerHTML = values.map((value, index) => `
        <div class="bar-col">
          <div class="bar" style="height:${Math.round((value / max) * 100)}%" title="${value} hours"></div>
          <span class="bar-label">${labels[index]}</span>
        </div>
      `).join('');
    }
    setApiStatus(summaryGrid, '');
  } catch (error) {
    setApiStatus(summaryGrid, error.message || 'Could not load dashboard data.', 'error');
  }
}

function initTasksPage() {
  const form = document.getElementById('task-form');
  const list = document.getElementById('task-list');
  if (!form || !list) return;
  let editingId = null;
  let tasks = [];

  const render = () => {
    const search = (document.getElementById('task-search')?.value || '').trim().toLowerCase();
    const filter = document.querySelector('[data-task-filter].active')?.dataset.taskFilter || 'All';
    const visibleTasks = tasks.filter(task => {
      const matchesSearch = !search || `${task.title} ${task.description}`.toLowerCase().includes(search);
      const matchesFilter = filter === 'All' || (filter === 'Completed' ? task.completed : !task.completed);
      return matchesSearch && matchesFilter;
    });
    list.innerHTML = visibleTasks.length ? visibleTasks.map(task => {
      const overdue = !task.completed && task.date < todayString();
      return `
      <div class="task-item ${task.completed ? 'done' : ''}" data-task-id="${task.id}">
        <button class="check" type="button" data-action="toggle" aria-label="${task.completed ? 'Mark incomplete' : 'Mark complete'}"></button>
        <div class="task-main">
          <h4>${escapeHtml(task.title)}</h4>
          <p>${escapeHtml(task.description || '')}</p>
          <div class="task-meta">
            <span>${overdue ? `<strong class="task-overdue">Overdue · </strong>` : ''}${escapeHtml(task.date || 'No due date')}</span>
            <span class="priority-pill priority-${String(task.priority).toLowerCase()}">${escapeHtml(formatEnum(task.priority))}</span>
            <span>${task.completed ? 'Completed' : 'Pending'}</span>
          </div>
        </div>
        <div class="actions-inline">
          <button class="icon-small" type="button" data-action="edit" title="Edit">✏️</button>
          <button class="icon-small" type="button" data-action="delete" title="Delete">🗑️</button>
        </div>
      </div>
    `;
    }).join('') : `<div class="empty-state">${tasks.length ? 'No tasks match this view.' : 'No tasks have been added yet.'}</div>`;
  };

  const loadTasks = async () => {
    setApiStatus(list, 'Loading tasks...', 'loading');
    try {
      const data = await apiRequest('/api/tasks');
      tasks = data.map(task => ({
        ...task,
        id: String(task.id),
        date: task.due_date,
        completed: task.status === 'completed'
      }));
      render();
      setApiStatus(list, '');
    } catch (error) {
      tasks = [];
      render();
      setApiStatus(list, error.message || 'Could not load tasks.', 'error');
    }
  };

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const data = new FormData(form);
    const title = String(data.get('title') || '').trim();
    const description = String(data.get('description') || '').trim();
    const date = String(data.get('date') || '');
    const priority = String(data.get('priority') || 'Medium');
    if (!title || !date) {
      showToast('Task title and due date are required.', 'error');
      return;
    }
    const wasEditing = Boolean(editingId);
    const submitButton = form.querySelector('[type="submit"]');
    submitButton.disabled = true;
    try {
      const task = {
        title,
        description,
        due_date: date,
        priority: priority.toLowerCase()
      };
      if (editingId) {
        const existing = tasks.find(item => item.id === editingId);
        if (!existing) throw new Error('The task being edited is no longer available.');
        task.status = existing.completed ? 'completed' : 'pending';
        await apiRequest(`/api/tasks/${editingId}`, 'PUT', task);
      } else {
        await apiRequest('/api/tasks', 'POST', task);
      }
      editingId = null;
      form.reset();
      form.querySelector('[name="date"]').value = todayString();
      submitButton.textContent = 'Add task';
      await loadTasks();
      showToast(wasEditing ? 'Task updated.' : 'Task added.');
    } catch (error) {
      setApiStatus(list, error.message || 'Could not save this task.', 'error');
      showToast(error.message || 'Could not save this task.', 'error');
    } finally {
      submitButton.disabled = false;
    }
  });

  list.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;
    const itemElement = button.closest('[data-task-id]');
    const id = itemElement?.dataset.taskId;
    const task = tasks.find(item => item.id === id);
    if (!task) return;
    const action = button.dataset.action;
    button.disabled = true;
    try {
      if (action === 'toggle') {
        const status = task.completed ? 'pending' : 'completed';
        await apiRequest(`/api/tasks/${id}/status`, 'PATCH', { status });
        tasks = tasks.map(item => item.id === id ? { ...item, completed: status === 'completed' } : item);
        render();
        showToast(status === 'completed' ? 'Task completed.' : 'Task marked pending.');
      } else if (action === 'delete') {
        await apiRequest(`/api/tasks/${id}`, 'DELETE');
        if (editingId === id) {
          editingId = null;
          form.reset();
          form.querySelector('[type="submit"]').textContent = 'Add task';
        }
        tasks = tasks.filter(item => item.id !== id);
        render();
        showToast('Task deleted.');
      } else if (action === 'edit') {
        editingId = id;
        form.querySelector('[name="title"]').value = task.title;
        form.querySelector('[name="description"]').value = task.description || '';
        form.querySelector('[name="date"]').value = task.date || '';
        form.querySelector('[name="priority"]').value = formatEnum(task.priority);
        form.querySelector('[type="submit"]').textContent = 'Update task';
        form.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    } catch (error) {
      setApiStatus(list, error.message || 'Could not update this task.', 'error');
      showToast(error.message || 'Could not update this task.', 'error');
    } finally {
      button.disabled = false;
    }
  });

  document.getElementById('task-search')?.addEventListener('input', render);
  document.querySelectorAll('[data-task-filter]').forEach(button => button.addEventListener('click', () => {
    document.querySelectorAll('[data-task-filter]').forEach(item => item.classList.remove('active'));
    button.classList.add('active');
    render();
  }));
  const dateInput = form.querySelector('[name="date"]');
  if (dateInput && !dateInput.value) dateInput.value = todayString();
  loadTasks();
}

function initPlannerPage() {
  const form = document.getElementById('planner-form');
  const list = document.getElementById('planner-list');
  if (!form || !list) return;
  let editingId = null;
  let items = [];

  const render = () => {
    const completedHours = items.filter(item => item.completed).reduce((sum, item) => sum + (Number(item.duration) || 0), 0);
    const totalHours = items.reduce((sum, item) => sum + (Number(item.duration) || 0), 0);
    const stats = document.getElementById('planner-stats');
    if (stats) stats.innerHTML = `
      <div class="mini-stat"><span>Total planned</span><strong>${totalHours}h</strong></div>
      <div class="mini-stat"><span>Completed</span><strong>${completedHours}h</strong></div>
      <div class="mini-stat"><span>Sessions</span><strong>${items.length}</strong></div>
    `;

    list.innerHTML = items.length ? items.slice().sort((a, b) => (a.date || '').localeCompare(b.date || '')).map(item => `
      <div class="topic-item ${item.completed ? 'done' : ''}" data-plan-id="${item.id}">
        <div class="task-main">
          <h4>${escapeHtml(item.subject)} - ${escapeHtml(item.topic)}</h4>
          <p>${escapeHtml(item.goal || 'No study goal entered.')}</p>
          <div class="task-meta">
            <span>${escapeHtml(item.date || 'No date')}</span>
            <span>${Number(item.duration).toFixed(2).replace(/\.?0+$/, '')} hour${Number(item.duration) === 1 ? '' : 's'}</span>
            <span>${item.completed ? 'Completed' : 'Pending'}</span>
          </div>
        </div>
        <div class="actions-inline">
          <button class="btn btn-secondary" type="button" data-action="toggle-plan">${item.completed ? 'Undo' : 'Complete'}</button>
          <button class="icon-small" type="button" data-action="edit-plan" title="Edit">✏️</button>
          <button class="icon-small" type="button" data-action="delete-plan" title="Delete">🗑️</button>
        </div>
      </div>
    `).join('') : '<div class="empty-state">No study sessions added yet.</div>';
  };

  const loadSessions = async () => {
    setApiStatus(list, 'Loading study plan...', 'loading');
    try {
      const data = await apiRequest('/api/planner');
      items = data.map(session => ({
        ...session,
        id: String(session.id),
        date: session.study_date,
        duration: Number(session.duration_hours),
        completed: session.status === 'completed'
      }));
      render();
      setApiStatus(list, '');
    } catch (error) {
      items = [];
      render();
      setApiStatus(list, error.message || 'Could not load the study plan.', 'error');
    }
  };

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const data = new FormData(form);
    const subject = String(data.get('subject') || '').trim();
    const topic = String(data.get('topic') || '').trim();
    const date = String(data.get('date') || '');
    const duration = Number(data.get('duration'));
    const goal = String(data.get('goal') || '').trim();
    if (!subject || !topic || !date || !duration || duration < 0.25) {
      showToast('Subject, topic, date and duration are required.', 'error');
      return;
    }
    const wasEditing = Boolean(editingId);
    const submitButton = form.querySelector('[type="submit"]');
    submitButton.disabled = true;
    try {
      const session = {
        subject,
        topic,
        study_date: date,
        duration_hours: duration,
        goal
      };
      if (editingId) {
        const existing = items.find(entry => entry.id === editingId);
        if (!existing) throw new Error('The study session being edited is no longer available.');
        session.status = existing.completed ? 'completed' : 'pending';
        await apiRequest(`/api/planner/${editingId}`, 'PUT', session);
      } else {
        await apiRequest('/api/planner', 'POST', session);
      }
      editingId = null;
      form.reset();
      form.querySelector('[name="date"]').value = todayString();
      submitButton.textContent = 'Add study session';
      await loadSessions();
      showToast(wasEditing ? 'Study session updated.' : 'Study session saved.');
    } catch (error) {
      setApiStatus(list, error.message || 'Could not save this study session.', 'error');
      showToast(error.message || 'Could not save this study session.', 'error');
    } finally {
      submitButton.disabled = false;
    }
  });

  list.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;
    const element = button.closest('[data-plan-id]');
    const id = element?.dataset.planId;
    const item = items.find(entry => entry.id === id);
    if (!item) return;
    button.disabled = true;
    try {
      if (button.dataset.action === 'toggle-plan') {
        const status = item.completed ? 'pending' : 'completed';
        await apiRequest(`/api/planner/${id}`, 'PATCH', { status });
        items = items.map(entry => entry.id === id ? { ...entry, completed: status === 'completed' } : entry);
        render();
        showToast(status === 'completed' ? 'Study session completed.' : 'Study session marked pending.');
      } else if (button.dataset.action === 'delete-plan') {
        await apiRequest(`/api/planner/${id}`, 'DELETE');
        if (editingId === id) {
          editingId = null;
          form.reset();
          form.querySelector('[name="date"]').value = todayString();
          form.querySelector('[type="submit"]').textContent = 'Add study session';
        }
        items = items.filter(entry => entry.id !== id);
        render();
        showToast('Study session deleted.');
      } else if (button.dataset.action === 'edit-plan') {
        editingId = id;
        form.querySelector('[name="subject"]').value = item.subject;
        form.querySelector('[name="topic"]').value = item.topic;
        form.querySelector('[name="date"]').value = item.date;
        form.querySelector('[name="duration"]').value = item.duration;
        form.querySelector('[name="goal"]').value = item.goal || '';
        form.querySelector('[type="submit"]').textContent = 'Update study session';
        form.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    } catch (error) {
      setApiStatus(list, error.message || 'Could not update this study session.', 'error');
      showToast(error.message || 'Could not update this study session.', 'error');
    } finally {
      button.disabled = false;
    }
  });

  form.querySelector('[name="date"]').value = todayString();
  loadSessions();
}

function initProfilePage() {
  const form = document.getElementById('profile-form');
  if (!form) return;
  const status = document.getElementById('profile-status');
  const retryButton = document.getElementById('profile-retry');
  const submitButton = form.querySelector('[type="submit"]');
  let hasSavedProfile = false;
  let isLoading = false;
  let isSaving = false;

  const setStatus = (message, type = '') => {
    if (!status) return;
    status.textContent = message;
    status.dataset.state = type;
  };

  const setFormDisabled = disabled => {
    form.querySelectorAll('input, button').forEach(element => {
      element.disabled = disabled;
    });
  };

  const fromApiProfile = data => ({
    name: data.name || '',
    email: data.email || '',
    college: data.college || '',
    degree: data.degree || '',
    department: data.department || '',
    semester: data.semester || '',
    time: data.study_time || '',
    skills: Array.isArray(data.technical_skills) ? data.technical_skills : [],
    interests: Array.isArray(data.interests) ? data.interests : [],
    goal: data.career_goal || ''
  });

  const populateForm = profile => {
    form.querySelector('[name="name"]').value = profile.name;
    form.querySelector('[name="email"]').value = profile.email;
    form.querySelector('[name="college"]').value = profile.college;
    form.querySelector('[name="degree"]').value = profile.degree;
    form.querySelector('[name="department"]').value = profile.department;
    form.querySelector('[name="semester"]').value = profile.semester;
    form.querySelector('[name="time"]').value = profile.time;
    form.querySelector('[name="skills"]').value = profile.skills.join(', ');
    form.querySelector('[name="interests"]').value = profile.interests.join(', ');
    form.querySelector('[name="goal"]').value = profile.goal;
  };

  const renderProfile = nextProfile => {
    const name = document.getElementById('profile-display-name');
    const profileAvatar = document.querySelector('.profile-avatar');
    const branch = document.getElementById('profile-display-branch');
    const goal = document.getElementById('profile-display-goal');
    const time = document.getElementById('profile-display-time');
    const chips = document.getElementById('skill-chips');
    const interests = document.getElementById('interest-chips');
    if (name) name.textContent = nextProfile.name || 'Student';
    if (profileAvatar) profileAvatar.textContent = getInitials(nextProfile.name);
    if (branch) branch.textContent = [nextProfile.department, nextProfile.semester].filter(Boolean).join(' • ') || 'Academic details not set';
    if (goal) goal.textContent = nextProfile.goal || 'Career goal not set';
    if (time) time.textContent = nextProfile.time || 'Study time not set';
    if (chips) chips.innerHTML = (nextProfile.skills || []).length
      ? nextProfile.skills.map(skill => `<span class="skill-chip">${escapeHtml(skill)}</span>`).join('')
      : '<span class="empty-inline">No skills listed</span>';
    if (interests) interests.innerHTML = (nextProfile.interests || []).length
      ? nextProfile.interests.map(interest => `<span class="skill-chip">${escapeHtml(interest)}</span>`).join('')
      : '<span class="empty-inline">No interests listed</span>';
  };
  renderProfile(currentProfile);

  const loadProfile = async () => {
    if (isLoading || !window.SkillZenAuth?.getProfile) {
      if (!window.SkillZenAuth?.getProfile) {
        setStatus('Profile service is unavailable. Please refresh the page and try again.', 'error');
      }
      return;
    }
    isLoading = true;
    setFormDisabled(true);
    if (retryButton) retryButton.hidden = true;
    setStatus('Loading your profile...', 'loading');
    try {
      const result = await window.SkillZenAuth.getProfile();
      if (!result.ok) throw new Error(result.error);
      currentProfile = fromApiProfile(result.payload.data);
      populateForm(currentProfile);
      renderProfile(currentProfile);
      updateGlobalProfile();
      hasSavedProfile = false;
      setStatus('Profile loaded.', 'success');
    } catch (error) {
      setStatus(error.message || 'Could not load your profile. Please try again.', 'error');
      if (retryButton) retryButton.hidden = false;
    } finally {
      isLoading = false;
      setFormDisabled(false);
    }
  };

  retryButton?.addEventListener('click', loadProfile);
  loadProfile();

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (isSaving || isLoading) return;
    const data = new FormData(form);
    const name = String(data.get('name') || '').trim();
    const payload = {
      name,
      college: String(data.get('college') || '').trim(),
      degree: String(data.get('degree') || '').trim(),
      department: String(data.get('department') || '').trim(),
      semester: String(data.get('semester') || '').trim(),
      study_time: String(data.get('time') || '').trim(),
      technical_skills: String(data.get('skills') || '').split(',').map(item => item.trim()).filter(Boolean),
      interests: String(data.get('interests') || '').split(',').map(item => item.trim()).filter(Boolean),
      career_goal: String(data.get('goal') || '').trim()
    };
    if (!name) {
      showToast('Student name is required.', 'error');
      return;
    }
    if (!window.SkillZenAuth?.saveProfile) {
      setStatus('Profile service is unavailable. Please refresh the page and try again.', 'error');
      return;
    }

    isSaving = true;
    submitButton.disabled = true;
    submitButton.textContent = 'Saving...';
    setStatus('Saving your profile...', 'loading');
    try {
      const method = hasSavedProfile ? 'PUT' : 'POST';
      const result = await window.SkillZenAuth.saveProfile(payload, method);
      if (!result.ok) throw new Error(result.error);
      currentProfile = fromApiProfile({ ...payload, email: form.elements.email.value });
      populateForm(currentProfile);
      renderProfile(currentProfile);
      updateGlobalProfile();
      hasSavedProfile = true;
      setStatus('Your profile was saved successfully.', 'success');
      showToast('Profile updated.');
    } catch (error) {
      setStatus(error.message || 'Could not save your profile. Please try again.', 'error');
      showToast('Could not save your profile.', 'error');
    } finally {
      isSaving = false;
      submitButton.disabled = false;
      submitButton.textContent = 'Save profile';
    }
  });
}

function initPlacementPage() {
  const form = document.getElementById('placement-form');
  const list = document.getElementById('placement-list');
  if (!form || !list) return;
  let editingId = null;
  let items = [];

  const render = () => {
    const overall = average(items, 'progress');
    const overallElement = document.querySelector('[data-placement-overall]');
    if (overallElement) overallElement.textContent = `${overall}%`;
    list.innerHTML = items.length ? items.map(item => `
      <div class="progress-item" data-placement-id="${item.id}">
        <div class="progress-meta"><strong>${escapeHtml(item.category)}${item.topic ? ` · ${escapeHtml(item.topic)}` : ''}</strong><span>${item.progress}%</span></div>
        <div class="progress-bar"><span style="width:${item.progress}%"></span></div>
        <div class="task-meta"><span>${escapeHtml(formatEnum(item.practice_status))}</span>${item.notes ? `<span>${escapeHtml(item.notes)}</span>` : ''}</div>
        <div class="actions-inline" style="margin-top:8px;">
          <button class="icon-small" type="button" data-action="edit-placement" title="Edit">✏️</button>
          <button class="icon-small" type="button" data-action="delete-placement" title="Delete">🗑️</button>
        </div>
      </div>
    `).join('') : '<div class="empty-state">No placement preparation areas have been added.</div>';
  };

  const loadRecords = async () => {
    setApiStatus(list, 'Loading placement preparation...', 'loading');
    try {
      const data = await apiRequest('/api/placement');
      items = data.map(record => ({
        ...record,
        id: String(record.id),
        progress: Number(record.progress),
        topic: record.topic || '',
        notes: record.notes || '',
        practice_status: String(record.practice_status || 'not_started').toLowerCase()
      }));
      render();
      setApiStatus(list, '');
    } catch (error) {
      items = [];
      render();
      setApiStatus(list, error.message || 'Could not load placement preparation.', 'error');
    }
  };

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const data = new FormData(form);
    const category = String(data.get('category') || '').trim();
    const topic = String(data.get('topic') || '').trim();
    const practiceStatus = String(data.get('practice_status') || 'not_started').toLowerCase();
    const progress = Number(data.get('progress'));
    const notes = String(data.get('note') || '').trim();
    if (!category || Number.isNaN(progress) || progress < 0 || progress > 100) {
      showToast('Category and progress from 0 to 100 are required.', 'error');
      return;
    }
    const wasEditing = Boolean(editingId);
    const submitButton = form.querySelector('[type="submit"]');
    submitButton.disabled = true;
    try {
      const record = { category, topic, practice_status: practiceStatus, progress, notes };
      if (editingId) {
        await apiRequest(`/api/placement/${editingId}`, 'PUT', record);
      } else {
        await apiRequest('/api/placement', 'POST', record);
      }
      editingId = null;
      form.reset();
      form.querySelector('[name="progress"]').value = 0;
      form.querySelector('[type="submit"]').textContent = 'Save preparation';
      await loadRecords();
      showToast(wasEditing ? 'Placement record updated.' : 'Placement preparation saved.');
    } catch (error) {
      setApiStatus(list, error.message || 'Could not save this placement record.', 'error');
      showToast(error.message || 'Could not save this placement record.', 'error');
    } finally {
      submitButton.disabled = false;
    }
  });

  list.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;
    const id = button.closest('[data-placement-id]')?.dataset.placementId;
    const item = items.find(entry => entry.id === id);
    if (!item) return;
    button.disabled = true;
    try {
      if (button.dataset.action === 'delete-placement') {
        await apiRequest(`/api/placement/${id}`, 'DELETE');
        if (editingId === id) {
          editingId = null;
          form.reset();
          form.querySelector('[name="progress"]').value = 0;
          form.querySelector('[type="submit"]').textContent = 'Save preparation';
        }
        items = items.filter(entry => entry.id !== id);
        render();
        showToast('Preparation area deleted.');
      } else if (button.dataset.action === 'edit-placement') {
        editingId = id;
        form.querySelector('[name="category"]').value = item.category;
        form.querySelector('[name="topic"]').value = item.topic;
        form.querySelector('[name="practice_status"]').value = item.practice_status;
        form.querySelector('[name="progress"]').value = item.progress;
        form.querySelector('[name="note"]').value = item.notes || '';
        form.querySelector('[type="submit"]').textContent = 'Update preparation';
        form.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    } catch (error) {
      setApiStatus(list, error.message || 'Could not update this placement record.', 'error');
      showToast(error.message || 'Could not update this placement record.', 'error');
    } finally {
      button.disabled = false;
    }
  });

  form.querySelector('[name="practice_status"]').value = 'not_started';
  loadRecords();
}

function initAnalyticsPage() {
  const chart = document.getElementById('analytics-chart');
  const summary = document.getElementById('analytics-summary');
  if (!chart && !summary && !document.querySelector('[data-analytics]')) return;
  const snapshotButton = document.getElementById('analytics-save-snapshot');
  const renderHistory = history => {
    if (!chart) return;
    const valuesByDate = new Map(history
      .filter(record => record.metric_key === 'study_hours_completed')
      .map(record => [record.snapshot_date, Number(record.metric_value)]));
    if (!valuesByDate.size) {
      chart.innerHTML = '<div class="empty-state">No saved progress snapshots yet. Save today’s snapshot to start tracking history.</div>';
      return;
    }
    const now = new Date();
    const values = [];
    const labels = [];
    const dates = [];
    for (let offset = 6; offset >= 0; offset--) {
      const date = new Date(now);
      date.setDate(now.getDate() - offset);
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      dates.push(key);
      labels.push(date.toLocaleDateString('en-US', { weekday: 'short' }));
      values.push(valuesByDate.get(key) || 0);
    }
    const max = Math.max(...values, 1);
    chart.innerHTML = values.map((value, index) => `
      <div class="bar-col">
        <div class="bar" style="height:${Math.round((value / max) * 100)}%" title="${value} completed hours on ${dates[index]}"></div>
        <span class="bar-label">${labels[index]}</span>
      </div>
    `).join('');
  };

  const loadAnalytics = async () => {
    if (summary) setApiStatus(summary, 'Loading analytics...', 'loading');
    try {
      const [stats, history] = await Promise.all([
        apiRequest('/api/analytics/dashboard'),
        apiRequest('/api/analytics/progress?days=30')
      ]);
      const values = {
        completionRate: stats.tasks.completion_rate,
        skillProgress: stats.skills.average_progress,
        studyHours: Number(stats.study.completed_hours),
        placementProgress: stats.placement.average_progress,
        applications: stats.internships.total
      };
      document.querySelectorAll('[data-analytics]').forEach(element => {
        const value = values[element.dataset.analytics];
        if (value !== undefined) {
          element.textContent = element.dataset.analytics === 'studyHours'
            ? `${Number(value).toFixed(1).replace(/\.?0+$/, '')}h`
            : element.dataset.analytics === 'applications'
              ? String(value)
              : `${value}%`;
        }
      });
      if (summary) {
        summary.innerHTML = `
          <div class="mini-stat"><span>Completed study hours</span><strong>${Number(stats.study.completed_hours).toFixed(1).replace(/\.?0+$/, '')}h</strong></div>
          <div class="mini-stat"><span>Task completion</span><strong>${stats.tasks.completion_rate}%</strong></div>
          <div class="mini-stat"><span>Applications</span><strong>${stats.internships.total}</strong></div>
        `;
        setApiStatus(summary, '');
      }
      renderHistory(history);
    } catch (error) {
      if (summary) setApiStatus(summary, error.message || 'Could not load analytics.', 'error');
    }
  };

  snapshotButton?.addEventListener('click', async () => {
    snapshotButton.disabled = true;
    try {
      await apiRequest('/api/analytics/snapshot', 'POST', {});
      await loadAnalytics();
      showToast('Today’s progress snapshot saved.');
    } catch (error) {
      if (summary) setApiStatus(summary, error.message || 'Could not save today’s snapshot.', 'error');
      showToast(error.message || 'Could not save today’s snapshot.', 'error');
    } finally {
      snapshotButton.disabled = false;
    }
  });

  loadAnalytics();
}

function initFloatingAssistant() {
  if (!document.querySelector('.topbar') || document.querySelector('.floating-assistant')) return;
  const fileName = window.location.pathname.split('/').pop() || 'index.html';
  if (['login.html', 'register.html'].includes(fileName)) return;

  const wrapper = document.createElement('aside');
  wrapper.className = 'floating-assistant';
  wrapper.setAttribute('aria-label', 'SkillZen AI assistant');
  wrapper.innerHTML = `
    <div class="assistant-greeting" role="status">
      <button type="button" class="assistant-greeting-close" aria-label="Dismiss greeting">×</button>
      <strong>Hi! I'm your SkillZen AI companion. What would you like to work on today?</strong>
    </div>
    <button class="holographic-assistant" type="button" aria-label="Open AI assistant" aria-expanded="false">
      <span class="robot-shadow"></span>
      <span class="robot-antenna"><i></i></span>
      <span class="robot-ear left"></span>
      <span class="robot-ear right"></span>
      <span class="robot-head">
        <span class="robot-face">
          <span class="robot-eye left"></span>
          <span class="robot-eye right"></span>
          <span class="robot-smile"></span>
        </span>
      </span>
      <span class="robot-body">
        <span class="robot-core"></span>
      </span>
      <span class="robot-arm left"></span>
      <span class="robot-arm right"></span>
    </button>
    <section class="floating-chat-panel" aria-label="AI assistant chat" hidden>
      <header class="floating-chat-header">
        <div><span class="status-dot"></span><strong>SkillZen AI</strong><small>Career & study companion</small></div>
        <button type="button" class="floating-chat-close" aria-label="Minimize assistant">−</button>
      </header>
      <div class="floating-chat-suggestions">
        <button type="button" data-float-prompt="Help me plan my study schedule">Plan my studies</button>
        <button type="button" data-float-prompt="Suggest skills for my career goal">Suggest skills</button>
        <button type="button" data-float-prompt="Help me prepare for placements">Prepare for placements</button>
      </div>
      <div class="floating-chat-messages" role="log" aria-live="polite"></div>
      <p class="floating-chat-status" role="status" aria-live="polite"></p>
      <form class="floating-chat-form">
        <input type="text" maxlength="4000" autocomplete="off" placeholder="Ask SkillZen AI..." aria-label="Message" />
        <button type="submit" aria-label="Send message">➤</button>
      </form>
    </section>
  `;
  document.body.appendChild(wrapper);

  const greeting = wrapper.querySelector('.assistant-greeting');
  const character = wrapper.querySelector('.holographic-assistant');
  const panel = wrapper.querySelector('.floating-chat-panel');
  const close = wrapper.querySelector('.floating-chat-close');
  const messagesEl = wrapper.querySelector('.floating-chat-messages');
  const statusEl = wrapper.querySelector('.floating-chat-status');
  const form = wrapper.querySelector('.floating-chat-form');
  const input = form.querySelector('input');
  let busy = false;
  let suppressClick = false;
  let dragState = null;

  const clamp = (value, minimum, maximum) => Math.min(Math.max(value, minimum), maximum);

  const positionChatPanel = () => {
    if (panel.hidden) return;
    const robotRect = wrapper.getBoundingClientRect();
    const panelWidth = Math.min(370, window.innerWidth - 24);
    const panelHeight = panel.offsetHeight || 590;
    const left = clamp(robotRect.left + robotRect.width - panelWidth, 12, window.innerWidth - panelWidth - 12);
    let top = robotRect.top - panelHeight - 12;
    if (top < 12) top = robotRect.bottom + 12;
    top = clamp(top, 12, Math.max(12, window.innerHeight - panelHeight - 12));
    panel.style.position = 'fixed';
    panel.style.width = `${panelWidth}px`;
    panel.style.left = `${left}px`;
    panel.style.right = 'auto';
    panel.style.top = `${top}px`;
    panel.style.bottom = 'auto';
  };

  const restoreAssistantPosition = () => {
    try {
      const saved = JSON.parse(localStorage.getItem('skillzen_assistant_position') || 'null');
      if (saved && Number.isFinite(saved.left) && Number.isFinite(saved.top)) {
        wrapper.style.left = `${clamp(saved.left, 8, window.innerWidth - 104)}px`;
        wrapper.style.top = `${clamp(saved.top, 8, window.innerHeight - 120)}px`;
        wrapper.style.right = 'auto';
        wrapper.style.bottom = 'auto';
      }
    } catch (_error) {
      // Keep the default bottom-right position if saved state is invalid.
    }
  };

  restoreAssistantPosition();

  character.style.touchAction = 'none';
  character.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const rect = wrapper.getBoundingClientRect();
    dragState = {
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startLeft: rect.left,
      startTop: rect.top,
      dragging: false
    };
    character.setPointerCapture?.(event.pointerId);
  });

  character.addEventListener('pointermove', event => {
    if (!dragState || dragState.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - dragState.startClientX;
    const deltaY = event.clientY - dragState.startClientY;
    if (!dragState.dragging && Math.hypot(deltaX, deltaY) < 6) return;
    dragState.dragging = true;
    wrapper.classList.add('is-dragging');
    wrapper.style.transition = 'none';
    wrapper.style.right = 'auto';
    wrapper.style.bottom = 'auto';
    const rect = wrapper.getBoundingClientRect();
    const left = clamp(dragState.startLeft + deltaX, 8, window.innerWidth - rect.width - 8);
    const top = clamp(dragState.startTop + deltaY, 8, window.innerHeight - rect.height - 8);
    wrapper.style.left = `${left}px`;
    wrapper.style.top = `${top}px`;
    if (!panel.hidden) positionChatPanel();
  });

  const finishAssistantDrag = event => {
    if (!dragState || dragState.pointerId !== event.pointerId) return;
    if (dragState.dragging) {
      suppressClick = true;
      const rect = wrapper.getBoundingRect();
      const distanceToLeft = rect.left;
      const distanceToRight = window.innerWidth - rect.right;
      const snappedLeft = distanceToLeft <= distanceToRight ? 8 : window.innerWidth - rect.width - 8;
      wrapper.style.transition = 'left 220ms ease, top 220ms ease';
      wrapper.style.left = `${snappedLeft}px`;
      wrapper.style.top = `${clamp(rect.top, 8, window.innerHeight - rect.height - 8)}px`;
      window.setTimeout(() => {
        wrapper.style.transition = '';
        wrapper.classList.remove('is-dragging');
        suppressClick = false;
        if (!panel.hidden) positionChatPanel();
      }, 240);
      try {
        localStorage.setItem('skillzen_assistant_position', JSON.stringify({
          left: snappedLeft,
          top: clamp(rect.top, 8, window.innerHeight - rect.height - 8)
        }));
      } catch (_error) {
        // Position persistence is optional.
      }
    }
    dragState = null;
  };

  character.addEventListener('pointerup', finishAssistantDrag);
  character.addEventListener('pointercancel', finishAssistantDrag);
  window.addEventListener('resize', () => {
    const rect = wrapper.getBoundingClientRect();
    const left = clamp(rect.left, 8, window.innerWidth - rect.width - 8);
    const top = clamp(rect.top, 8, window.innerHeight - rect.height - 8);
    wrapper.style.right = 'auto';
    wrapper.style.bottom = 'auto';
    wrapper.style.left = `${left}px`;
    wrapper.style.top = `${top}px`;
    if (!panel.hidden) positionChatPanel();
  });

  greeting.querySelector('.assistant-greeting-close').addEventListener('click', () => {
    greeting.classList.add('dismissed');
  });
  character.addEventListener('click', () => {
    if (suppressClick) return;
    const opening = panel.hidden;
    panel.hidden = !opening;
    character.setAttribute('aria-expanded', String(opening));
    greeting.classList.add('dismissed');
    if (opening) {
      positionChatPanel();
      input.focus();
    }
  });
  close.addEventListener('click', () => {
    panel.hidden = true;
    character.setAttribute('aria-expanded', 'false');
  });

  const renderMessages = messages => {
    messagesEl.innerHTML = messages.length ? messages.map(message => `
      <div class="floating-chat-message ${message.role === 'user' ? 'user' : 'bot'}">
        ${escapeHtml(typeof message.content === 'string' ? message.content : '')}
      </div>
    `).join('') : '<div class="floating-chat-empty">Ask a question to begin.</div>';
    messagesEl.scrollTop = messagesEl.scrollHeight;
  };

  const loadHistory = async () => {
    statusEl.textContent = 'Loading conversation...';
    try {
      const result = await apiRequest('/api/assistant/history');
      renderMessages(Array.isArray(result?.messages) ? result.messages : []);
      statusEl.textContent = '';
    } catch (error) {
      statusEl.textContent = error.message || 'Could not load the conversation.';
      statusEl.dataset.state = 'error';
    }
  };
  loadHistory();

  const send = async text => {
    if (!text || busy) return;
    busy = true;
    form.querySelector('button').disabled = true;
    statusEl.textContent = 'Thinking...';
    statusEl.dataset.state = 'loading';
    const pending = [{ role: 'user', content: text }];
    renderMessages(pending);
    try {
      const result = await apiRequest('/api/assistant/chat', 'POST', { message: text });
      renderMessages(Array.isArray(result?.messages) ? result.messages : pending);
      statusEl.textContent = '';
      statusEl.dataset.state = '';
    } catch (error) {
      statusEl.textContent = error.message || 'The assistant is unavailable. Please try again.';
      statusEl.dataset.state = 'error';
    } finally {
      busy = false;
      form.querySelector('button').disabled = false;
    }
  };

  form.addEventListener('submit', event => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    send(text);
  });
  wrapper.querySelectorAll('[data-float-prompt]').forEach(button => {
    button.addEventListener('click', () => {
      input.value = button.dataset.floatPrompt;
      form.requestSubmit();
    });
  });
}

function initAssistantPage() {
  const form = document.getElementById('assistant-form');
  const input = document.getElementById('assistant-input');
  const chat = document.getElementById('assistant-chat');
  if (!form || !input || !chat) return;
  const careerButton = document.getElementById('predict-career');
  const careerStatus = document.getElementById('career-prediction-status');
  const careerResult = document.getElementById('career-prediction-result');
  const chatStatus = document.getElementById('assistant-chat-status');
  const retryButton = document.getElementById('assistant-retry');
  const sendButton = form.querySelector('button[type="submit"]');
  const clearButton = document.getElementById('clear-chat');
  const maximumMessageLength = 4000;
  let messages = [];
  let isSending = false;
  let isBusy = false;
  let historyLoaded = false;
  let pendingMessage = null;

  const setChatStatus = (message, state = '') => {
    if (!chatStatus) return;
    chatStatus.textContent = message;
    chatStatus.dataset.state = state;
    chatStatus.hidden = !message;
  };

  const setBusy = busy => {
    isBusy = busy;
    input.disabled = busy || !historyLoaded;
    if (sendButton) sendButton.disabled = busy || !historyLoaded;
    if (clearButton) clearButton.disabled = busy || !historyLoaded;
    document.querySelectorAll('.suggestion-tag').forEach(button => {
      button.disabled = busy || !historyLoaded;
    });
  };

  const assistantErrorMessage = (error, fallback) => {
    const message = error?.message || '';
    if (error?.name === 'AbortError') {
      return 'The assistant request timed out. Check your connection and try again.';
    }
    if (/failed to fetch|networkerror|load failed/i.test(message)) {
      return 'Could not reach the SkillZen API. Check that Flask is running and try again.';
    }
    return message || fallback;
  };

  careerButton?.addEventListener('click', async () => {
    careerButton.disabled = true;
    careerStatus.textContent = 'Analyzing your saved profile and skills...';
    careerResult.hidden = true;
    try {
      const prediction = await apiRequest('/api/career/predict');
      document.getElementById('career-prediction-domain').textContent = prediction.predicted_domain;
      document.getElementById('career-prediction-probability').textContent =
        `Highest model estimate: ${Math.round(prediction.probability * 100)}%`;
      document.getElementById('career-prediction-options').innerHTML =
        prediction.probabilities.slice(0, 3).map(option => `
          <li>${escapeHtml(option.domain)}: ${Math.round(option.probability * 100)}%</li>
        `).join('');
      document.getElementById('career-prediction-notice').textContent = prediction.notice;
      careerStatus.textContent = '';
      careerResult.hidden = false;
    } catch (error) {
      careerStatus.textContent = error.message || 'Could not generate a career prediction.';
    } finally {
      careerButton.disabled = false;
    }
  });

  const render = () => {
    const visibleMessages = pendingMessage ? [...messages, pendingMessage] : messages;
    chat.innerHTML = visibleMessages.length ? visibleMessages.map(message => {
      const isUser = message.role === 'user';
      return `
        <div class="chat-message ${isUser ? 'user' : 'bot'}">
          <span class="author">${isUser ? 'You' : 'SkillZen AI'}</span>
          <div class="message-text">${escapeHtml(typeof message.content === 'string' ? message.content : '')}</div>
        </div>
      `;
    }).join('') : '<div class="empty-state">No conversation yet. Ask a question to get started.</div>';
    if (isSending) {
      chat.insertAdjacentHTML('beforeend', `
        <div class="chat-message bot assistant-thinking" role="status">
          <span class="author">SkillZen AI</span>
          <div class="message-text">Thinking...</div>
        </div>
      `);
    }
    chat.scrollTop = chat.scrollHeight;
  };

  const loadHistory = async () => {
    if (retryButton) retryButton.hidden = true;
    setChatStatus('Loading your conversation...', 'loading');
    setBusy(true);
    try {
      const result = await apiRequest('/api/assistant/history');
      messages = Array.isArray(result?.messages) ? result.messages : [];
      historyLoaded = true;
      setChatStatus('');
      render();
    } catch (error) {
      setChatStatus(
        assistantErrorMessage(error, 'Could not load your conversation.'),
        'error'
      );
      if (retryButton) retryButton.hidden = false;
    } finally {
      if (historyLoaded) setBusy(false);
    }
  };

  retryButton?.addEventListener('click', loadHistory);

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (isBusy || !historyLoaded) return;
    const text = input.value.trim();
    if (!text) {
      setChatStatus('Type a question before sending.', 'error');
      return;
    }
    if (text.length > maximumMessageLength) {
      setChatStatus(`Keep your message to ${maximumMessageLength} characters or fewer.`, 'error');
      return;
    }

    pendingMessage = { role: 'user', content: text };
    isSending = true;
    setBusy(true);
    setChatStatus('SkillZen AI is preparing a response...', 'loading');
    render();
    try {
      const result = await apiRequest('/api/assistant/chat', 'POST', { message: text });
      if (!Array.isArray(result?.messages)) {
        throw new Error('The assistant returned an invalid response. Please try again.');
      }
      messages.push(...result.messages);
      input.value = '';
      setChatStatus('');
      render();
    } catch (error) {
      setChatStatus(
        assistantErrorMessage(error, 'The assistant is unavailable. Please try again.'),
        'error'
      );
    } finally {
      pendingMessage = null;
      isSending = false;
      setBusy(false);
      render();
    }
  });

  clearButton?.addEventListener('click', async () => {
    if (isBusy || !historyLoaded) return;
    if (!window.confirm('Clear your saved SkillZen AI conversation?')) return;
    setBusy(true);
    setChatStatus('Clearing your conversation...', 'loading');
    try {
      await apiRequest('/api/assistant/history', 'DELETE');
      saveStoredData(STORAGE_KEYS.chat, []);
      messages = [];
      render();
      setChatStatus('Conversation cleared.', 'success');
    } catch (error) {
      setChatStatus(
        assistantErrorMessage(error, 'Could not clear your conversation.'),
        'error'
      );
    } finally {
      setBusy(false);
    }
  });
  document.querySelectorAll('.suggestion-tag').forEach(button => button.addEventListener('click', () => {
    if (isBusy || !historyLoaded) return;
    input.value = button.dataset.prompt || button.textContent.trim();
    input.focus();
  }));
  render();
  loadHistory();
}

document.addEventListener('DOMContentLoaded', () => {
  activateNavigation();
  initSidebar();
  applyTheme(getSavedTheme());
  initThemeControl();
  initFloatingAssistant();
  updateGlobalProfile();
  renderDashboard();
  initTasksPage();
  initPlannerPage();
  initSkillsPage();
  initInternshipsPage();
  initProfilePage();
  initPlacementPage();
  initAnalyticsPage();
  initAssistantPage();
  initSmartNotifications();

  window.addEventListener('storage', () => {
    updateGlobalProfile();
    renderDashboard();
    refreshSmartNotifications();
  });
});

function initSkillsPage() {
  const form = document.getElementById('skill-form');
  const list = document.getElementById('skill-list');
  if (!form || !list) return;
  const catalogList = document.getElementById('skill-catalog');
  const categoryFilter = document.getElementById('skill-catalog-category');
  const gapContent = document.getElementById('skill-gap-content');
  const resourceList = document.getElementById('skill-resources');
  const projectList = document.getElementById('skill-projects');
  const resourceTitle = document.getElementById('selected-skill-resource-title');
  const projectTitle = document.getElementById('selected-skill-project-title');
  let editingId = null;
  let skills = [];
  let catalogSkills = [];
  let selectedCatalogSkillId = null;

  const normalizeSkillName = value => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');

  const render = () => {
    const search = (document.getElementById('skill-search')?.value || '').trim().toLowerCase();
    const visibleSkills = search
      ? skills.filter(skill => `${skill.name} ${skill.category} ${skill.goal}`.toLowerCase().includes(search))
      : skills;
    list.innerHTML = visibleSkills.length ? visibleSkills.map(item => `
      <div class="skill-item" data-skill-id="${item.id}">
        <div class="progress-meta"><strong>${escapeHtml(item.name)}</strong><span>${item.progress}%</span></div>
        <div class="task-meta"><span>${escapeHtml(item.category)}</span><span>${escapeHtml(formatEnum(item.proficiency))}</span><span>${escapeHtml(item.goal || 'No learning goal')}</span></div>
        <div class="progress-bar"><span style="width:${item.progress}%"></span></div>
        <div class="actions-inline" style="margin-top:12px;">
          <button class="icon-small" type="button" data-action="edit-skill" title="Edit">✏️</button>
          <button class="icon-small" type="button" data-action="delete-skill" title="Delete">🗑️</button>
        </div>
      </div>
    `).join('') : '<div class="empty-state">No skills match this view.</div>';
  };

  const renderGapAnalysis = gap => {
    if (!gapContent || !gap) return;
    const trackedSkills = gap.tracked_skills;
    const trackedMarkup = trackedSkills.length
      ? trackedSkills.map(name => `<span class="skill-gap-chip is-tracked">${escapeHtml(name)}</span>`).join('')
      : '<p class="skill-gap-empty">No mapped skills are tracked yet.</p>';
    const missingMarkup = gap.skills_to_develop.length
      ? gap.skills_to_develop.map(name => `<span class="skill-gap-chip is-needed">${escapeHtml(name)}</span>`).join('')
      : `<p class="skill-gap-empty">${gap.status === 'matched' ? 'You are tracking all skills in this curated map.' : 'A skill map will appear when a supported career goal is available.'}</p>`;
    gapContent.innerHTML = `
      <p class="skill-gap-message">${escapeHtml(gap.message)}</p>
      ${gap.domain ? `<p class="skill-gap-domain"><strong>Career area:</strong> ${escapeHtml(gap.domain)}</p>` : ''}
      ${gap.career_goal ? `<p class="skill-gap-domain"><strong>Your goal:</strong> ${escapeHtml(gap.career_goal)}</p>` : ''}
      ${gap.status === 'matched' ? `<p class="skill-gap-domain">You track ${gap.tracked_expected_skills.length} of ${gap.expected_skills.length} skills in this curated map.</p>` : ''}
      <div class="skill-gap-group">
        <h4>Already tracked</h4>
        <div class="skill-gap-chips">${trackedMarkup}</div>
      </div>
      <div class="skill-gap-group">
        <h4>Skills to develop</h4>
        <div class="skill-gap-chips">${missingMarkup}</div>
      </div>
    `;
  };

  const renderSelectedSkill = () => {
    const selected = catalogSkills.find(skill => skill.id === selectedCatalogSkillId);
    if (!selected) {
      if (resourceList) resourceList.innerHTML = '<div class="empty-state">Select a catalogue skill to view learning resources.</div>';
      if (projectList) projectList.innerHTML = '<div class="empty-state">Select a catalogue skill to view project ideas.</div>';
      if (resourceTitle) resourceTitle.textContent = 'Choose a skill in the explorer to view resources.';
      if (projectTitle) projectTitle.textContent = 'Choose a skill in the explorer to view project ideas.';
      return;
    }

    if (resourceTitle) resourceTitle.textContent = `Curated resources for ${selected.name}`;
    if (projectTitle) projectTitle.textContent = `Project ideas for ${selected.name}`;
    if (resourceList) {
      resourceList.innerHTML = selected.resources.length ? selected.resources.map(resource => {
        const safeUrl = /^https:\/\/[^\s]+$/i.test(resource.url) ? resource.url : '';
        return `
          <article class="skill-resource-card">
            <div>
              <h4>${escapeHtml(resource.title)}</h4>
              <p>${escapeHtml(resource.provider)} <span aria-hidden="true">·</span> ${escapeHtml(resource.type)}</p>
            </div>
            ${safeUrl
              ? `<a class="btn btn-secondary skill-resource-link" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">Open resource<span class="visually-hidden">: ${escapeHtml(resource.title)} (opens in a new tab)</span></a>`
              : '<span class="skill-resource-unavailable">Link unavailable</span>'}
          </article>
        `;
      }).join('') : '<div class="empty-state">No resources are listed for this skill yet.</div>';
    }
    if (projectList) {
      projectList.innerHTML = selected.projects.length ? selected.projects.map(project => `
        <article class="skill-project-card">
          <div class="skill-project-heading">
            <h4>${escapeHtml(project.title)}</h4>
            <span class="skill-difficulty">${escapeHtml(project.difficulty)}</span>
          </div>
          <p>${escapeHtml(project.description)}</p>
          <p class="skill-project-requirements"><strong>Required skills:</strong> ${project.required_skills.map(escapeHtml).join(', ')}</p>
        </article>
      `).join('') : '<div class="empty-state">No project suggestions are listed for this skill yet.</div>';
    }
  };

  const renderCatalog = () => {
    if (!catalogList) return;
    const search = (document.getElementById('skill-catalog-search')?.value || '').trim().toLowerCase();
    const category = categoryFilter?.value || '';
    const visibleSkills = catalogSkills.filter(skill => {
      const matchesCategory = !category || skill.category === category;
      const matchesSearch = !search || `${skill.name} ${skill.category} ${skill.description}`.toLowerCase().includes(search);
      return matchesCategory && matchesSearch;
    });
    if (!visibleSkills.some(skill => skill.id === selectedCatalogSkillId)) {
      selectedCatalogSkillId = visibleSkills[0]?.id || null;
    }

    catalogList.innerHTML = visibleSkills.length ? visibleSkills.map(skill => {
      const isTracked = skills.some(existing => normalizeSkillName(existing.name) === normalizeSkillName(skill.name));
      const isSelected = selectedCatalogSkillId === skill.id;
      return `
        <article class="skill-catalog-card${isSelected ? ' is-selected' : ''}" data-catalog-id="${escapeHtml(skill.id)}">
          <div class="skill-catalog-card-heading">
            <div>
              <span class="skill-category-label">${escapeHtml(skill.category)}</span>
              <h4>${escapeHtml(skill.name)}</h4>
            </div>
            ${isTracked ? '<span class="skill-tracked-label">Tracked</span>' : ''}
          </div>
          <p>${escapeHtml(skill.description)}</p>
          <div class="skill-catalog-actions">
            <button class="btn btn-secondary" type="button" data-action="select-catalog-skill" aria-pressed="${isSelected}">View details</button>
            <button class="btn btn-primary" type="button" data-action="track-catalog-skill" ${isTracked ? 'disabled' : ''}>${isTracked ? 'Already tracked' : 'Add to My Skills'}</button>
          </div>
        </article>
      `;
    }).join('') : '<div class="empty-state">No catalogue skills match these filters.</div>';
    renderSelectedSkill();
  };

  const loadExplorer = async () => {
    if (!catalogList) return;
    setApiStatus(catalogList, 'Loading the skill catalogue...', 'loading');
    try {
      const data = await apiRequest('/api/skills/explorer');
      catalogSkills = data.skills;
      const selectedCategory = categoryFilter?.value || '';
      if (categoryFilter) {
        categoryFilter.innerHTML = `<option value="">All categories</option>${data.categories.map(category => `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`).join('')}`;
        categoryFilter.value = data.categories.includes(selectedCategory) ? selectedCategory : '';
      }
      if (!catalogSkills.some(skill => skill.id === selectedCatalogSkillId)) {
        selectedCatalogSkillId = catalogSkills[0]?.id || null;
      }
      renderCatalog();
      renderGapAnalysis(data.gap_analysis);
      setApiStatus(catalogList, '');
      if (gapContent) setApiStatus(gapContent, '');
    } catch (error) {
      catalogSkills = [];
      renderCatalog();
      if (gapContent) {
        gapContent.innerHTML = '<div class="empty-state">Could not load career skill recommendations.</div>';
        setApiStatus(gapContent, error.message || 'Could not load the skill gap analysis.', 'error');
      }
      setApiStatus(catalogList, error.message || 'Could not load the skill catalogue.', 'error');
    }
  };

  const loadSkills = async () => {
    setApiStatus(list, 'Loading skills...', 'loading');
    try {
      const data = await apiRequest('/api/skills');
      skills = data.map(skill => ({
        ...skill,
        id: String(skill.id),
        progress: Number(skill.progress),
        goal: skill.learning_goal || '',
        proficiency: String(skill.proficiency || 'beginner').toLowerCase()
      }));
      render();
      renderCatalog();
      setApiStatus(list, '');
    } catch (error) {
      skills = [];
      render();
      renderCatalog();
      setApiStatus(list, error.message || 'Could not load skills.', 'error');
    }
  };

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const data = new FormData(form);
    const name = String(data.get('name') || '').trim();
    const category = String(data.get('category') || '').trim();
    const progress = Number(data.get('progress'));
    const goal = String(data.get('goal') || '').trim();
    const proficiency = String(data.get('proficiency') || 'beginner').toLowerCase();
    if (!name || !category || Number.isNaN(progress) || progress < 0 || progress > 100) {
      showToast('Skill name, category and a progress value from 0 to 100 are required.', 'error');
      return;
    }
    if (skills.some(skill => skill.id !== editingId && normalizeSkillName(skill.name) === normalizeSkillName(name))) {
      showToast('This skill is already being tracked.', 'error');
      return;
    }
    const wasEditing = Boolean(editingId);
    const submitButton = form.querySelector('[type="submit"]');
    submitButton.disabled = true;
    try {
      const skill = { name, category, progress, proficiency, learning_goal: goal };
      if (editingId) {
        await apiRequest(`/api/skills/${editingId}`, 'PUT', skill);
      } else {
        await apiRequest('/api/skills', 'POST', skill);
      }
      editingId = null;
      form.reset();
      form.querySelector('[name="progress"]').value = 0;
      form.querySelector('[type="submit"]').textContent = 'Save skill';
      await Promise.all([loadSkills(), loadExplorer()]);
      showToast(wasEditing ? 'Skill updated.' : 'Skill saved.');
    } catch (error) {
      setApiStatus(list, error.message || 'Could not save this skill.', 'error');
      showToast(error.message || 'Could not save this skill.', 'error');
    } finally {
      submitButton.disabled = false;
    }
  });

  list.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;
    const id = button.closest('[data-skill-id]')?.dataset.skillId;
    const item = skills.find(skill => skill.id === id);
    if (!item) return;
    button.disabled = true;
    try {
      if (button.dataset.action === 'delete-skill') {
        await apiRequest(`/api/skills/${id}`, 'DELETE');
        skills = skills.filter(skill => skill.id !== id);
        render();
        renderCatalog();
        await loadExplorer();
        showToast('Skill deleted.');
      } else if (button.dataset.action === 'edit-skill') {
        editingId = id;
        form.querySelector('[name="name"]').value = item.name;
        form.querySelector('[name="category"]').value = item.category;
        form.querySelector('[name="progress"]').value = item.progress;
        form.querySelector('[name="proficiency"]').value = item.proficiency;
        form.querySelector('[name="goal"]').value = item.goal || '';
        form.querySelector('[type="submit"]').textContent = 'Update skill';
        form.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    } catch (error) {
      setApiStatus(list, error.message || 'Could not update this skill.', 'error');
      showToast(error.message || 'Could not update this skill.', 'error');
    } finally {
      button.disabled = false;
    }
  });

  document.getElementById('skill-search')?.addEventListener('input', render);
  document.getElementById('skill-catalog-search')?.addEventListener('input', renderCatalog);
  categoryFilter?.addEventListener('change', renderCatalog);
  catalogList?.addEventListener('click', async event => {
    const button = event.target.closest('button');
    const card = button?.closest('[data-catalog-id]');
    if (!button || !card) return;
    const catalogSkill = catalogSkills.find(skill => skill.id === card.dataset.catalogId);
    if (!catalogSkill) return;

    if (button.dataset.action === 'select-catalog-skill') {
      selectedCatalogSkillId = catalogSkill.id;
      renderCatalog();
      return;
    }
    if (button.dataset.action !== 'track-catalog-skill') return;
    if (skills.some(skill => normalizeSkillName(skill.name) === normalizeSkillName(catalogSkill.name))) {
      showToast('This skill is already being tracked.', 'error');
      renderCatalog();
      return;
    }

    button.disabled = true;
    try {
      await apiRequest('/api/skills', 'POST', {
        name: catalogSkill.name,
        category: catalogSkill.category,
        progress: 0,
        proficiency: 'beginner',
        learning_goal: ''
      });
      await Promise.all([loadSkills(), loadExplorer()]);
      showToast(`${catalogSkill.name} added to My Skills.`);
    } catch (error) {
      setApiStatus(catalogList, error.message || 'Could not add this skill.', 'error');
      showToast(error.message || 'Could not add this skill.', 'error');
    } finally {
      button.disabled = false;
    }
  });
  form.querySelector('[name="proficiency"]').value = 'beginner';
  loadSkills();
  loadExplorer();
}

function initInternshipsPage() {
  const form = document.getElementById('internship-form');
  const table = document.getElementById('internship-table');
  if (!form || !table) return;
  let editingId = null;
  let items = [];

  const render = () => {
    const search = (document.getElementById('internship-search')?.value || '').trim().toLowerCase();
    const activeFilter = document.querySelector('[data-filter].active')?.dataset.filter || 'All';
    const visibleItems = items.filter(item => {
      const matchesSearch = !search || `${item.company} ${item.role}`.toLowerCase().includes(search);
      return matchesSearch && (activeFilter === 'All' || item.status === activeFilter.toLowerCase());
    });
    table.innerHTML = visibleItems.length ? `
      <table class="app-table">
        <thead><tr><th>Company</th><th>Role</th><th>Applied</th><th>Deadline</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>${visibleItems.map(item => `
          <tr data-internship-id="${item.id}">
            <td>${escapeHtml(item.company)}</td>
            <td>${escapeHtml(item.role)}${item.eligibility ? `<div class="task-meta">${escapeHtml(item.eligibility)}</div>` : ''}</td>
            <td>${escapeHtml(item.date)}</td><td>${escapeHtml(item.deadline || '-')}</td>
            <td><span class="status-badge status-${item.status}">${escapeHtml(formatEnum(item.status))}</span></td>
            <td><div class="actions-inline">
              <button class="icon-small" type="button" data-action="edit-internship" title="Edit">✏️</button>
              <button class="icon-small" type="button" data-action="delete-internship" title="Delete">🗑️</button>
            </div></td>
          </tr>
        `).join('')}</tbody>
      </table>
    ` : `<div class="empty-state">${items.length ? 'No applications match this view.' : 'No internship applications added yet.'}</div>`;
  };

  const loadInternships = async () => {
    setApiStatus(table, 'Loading applications...', 'loading');
    try {
      const data = await apiRequest('/api/internships');
      items = data.map(internship => ({
        ...internship,
        id: String(internship.id),
        date: internship.application_date,
        eligibility: internship.eligibility || '',
        status: String(internship.status || 'applied').toLowerCase()
      }));
      render();
      setApiStatus(table, '');
    } catch (error) {
      items = [];
      render();
      setApiStatus(table, error.message || 'Could not load internship applications.', 'error');
    }
  };

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const data = new FormData(form);
    const company = String(data.get('company') || '').trim();
    const role = String(data.get('role') || '').trim();
    const date = String(data.get('date') || '');
    const deadline = String(data.get('deadline') || '');
    const eligibility = String(data.get('eligibility') || '').trim();
    const status = String(data.get('status') || 'applied').toLowerCase();
    if (!company || !role || !date) {
      showToast('Company, role and application date are required.', 'error');
      return;
    }
    const wasEditing = Boolean(editingId);
    const submitButton = form.querySelector('[type="submit"]');
    submitButton.disabled = true;
    try {
      const internship = {
        company,
        role,
        eligibility,
        application_date: date,
        deadline,
        status
      };
      if (editingId) {
        await apiRequest(`/api/internships/${editingId}`, 'PUT', internship);
      } else {
        await apiRequest('/api/internships', 'POST', internship);
      }
      editingId = null;
      form.reset();
      form.querySelector('[name="date"]').value = todayString();
      form.querySelector('[type="submit"]').textContent = 'Add application';
      await loadInternships();
      showToast(wasEditing ? 'Internship application updated.' : 'Internship application saved.');
    } catch (error) {
      setApiStatus(table, error.message || 'Could not save this application.', 'error');
      showToast(error.message || 'Could not save this application.', 'error');
    } finally {
      submitButton.disabled = false;
    }
  });

  table.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;
    const id = button.closest('[data-internship-id]')?.dataset.internshipId;
    const item = items.find(entry => entry.id === id);
    if (!item) return;
    button.disabled = true;
    try {
      if (button.dataset.action === 'delete-internship') {
        await apiRequest(`/api/internships/${id}`, 'DELETE');
        if (editingId === id) {
          editingId = null;
          form.reset();
          form.querySelector('[name="date"]').value = todayString();
          form.querySelector('[type="submit"]').textContent = 'Add application';
        }
        items = items.filter(entry => entry.id !== id);
        render();
        showToast('Application deleted.');
      } else if (button.dataset.action === 'edit-internship') {
        editingId = id;
        form.querySelector('[name="company"]').value = item.company;
        form.querySelector('[name="role"]').value = item.role;
        form.querySelector('[name="date"]').value = item.date;
        form.querySelector('[name="deadline"]').value = item.deadline || '';
        form.querySelector('[name="eligibility"]').value = item.eligibility || '';
        form.querySelector('[name="status"]').value = item.status;
        form.querySelector('[type="submit"]').textContent = 'Update application';
        form.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    } catch (error) {
      setApiStatus(table, error.message || 'Could not update this application.', 'error');
      showToast(error.message || 'Could not update this application.', 'error');
    } finally {
      button.disabled = false;
    }
  });

  document.getElementById('internship-search')?.addEventListener('input', render);
  document.querySelectorAll('[data-filter]').forEach(button => button.addEventListener('click', () => {
    document.querySelectorAll('[data-filter]').forEach(item => item.classList.remove('active'));
    button.classList.add('active');
    render();
  }));
  form.querySelector('[name="date"]').value = todayString();
  loadInternships();
}
