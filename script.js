const STORAGE_KEYS = {
  chat: 'skillzen_chat',
  reminderSettings: 'skillzen_reminder_settings',
  sentReminders: 'skillzen_sent_reminders'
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

function showReminderPopup(reminder) {
  let container = document.getElementById('reminder-popups');
  if (!container) {
    container = document.createElement('div');
    container.id = 'reminder-popups';
    container.className = 'reminder-popups';
    container.setAttribute('aria-live', 'polite');
    container.setAttribute('aria-relevant', 'additions');
    document.body.appendChild(container);
  }
  const popup = document.createElement('div');
  popup.className = `reminder-popup reminder-${reminder.kind}`;
  popup.setAttribute('role', 'status');
  popup.innerHTML = `
    <div class="reminder-popup-copy">
      <strong>${escapeHtml(reminder.title)}</strong>
      <span>${escapeHtml(reminder.message)}</span>
    </div>
    <button class="reminder-dismiss" type="button" aria-label="Dismiss reminder">×</button>
  `;
  const dismiss = () => {
    popup.classList.add('reminder-popup-hiding');
    setTimeout(() => popup.remove(), 220);
  };
  popup.querySelector('.reminder-dismiss').addEventListener('click', dismiss);
  container.appendChild(popup);
  setTimeout(dismiss, 8000);

  if (typeof window.Notification === 'function' && window.Notification.permission === 'granted') {
    new window.Notification(reminder.title, {
      body: reminder.message,
      tag: reminder.key
    });
  }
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
  const unread = visible.filter(notification => !notification.is_read);
  const count = document.getElementById('notification-count');
  if (count) {
    count.textContent = unread.length > 9 ? '9+' : String(unread.length);
    count.hidden = unread.length === 0;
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

  const sent = getStoredData(STORAGE_KEYS.sentReminders, []);
  const sentKeys = new Set(Array.isArray(sent) ? sent : []);
  const newReminders = unread.map(notification => ({
    key: `notification:${notification.id}`,
    kind: NOTIFICATION_SETTINGS[notification.type],
    title: notification.title,
    message: notification.message,
    href: notification.related_task_id ? 'tasks.html' : 'planner.html'
  })).filter(reminder => !sentKeys.has(reminder.key));
  if (newReminders.length) {
    newReminders.forEach(reminder => {
      showReminderPopup(reminder);
      sentKeys.add(reminder.key);
    });
    saveStoredData(STORAGE_KEYS.sentReminders, Array.from(sentKeys).slice(-500));
  }
}

async function refreshSmartNotifications(generate = false) {
  const list = document.getElementById('notification-list');
  if (!list) return;
  setApiStatus(list, 'Loading notifications...', 'loading');
  try {
    if (generate) await apiRequest('/api/notifications/generate-reminders', 'POST', {});
    notificationRecords = await apiRequest('/api/notifications?limit=100');
    renderSmartNotifications();
    setApiStatus(list, '');
  } catch (error) {
    setApiStatus(list, error.message || 'Could not load notifications.', 'error');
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
  refreshSmartNotifications(true);
  window.setInterval(() => refreshSmartNotifications(), 60000);
}

function initSidebar() {
  const sidebar = document.querySelector('.sidebar');
  const toggle = document.querySelector('.mobile-toggle');
  if (!sidebar || !toggle) return;
  toggle.addEventListener('click', () => sidebar.classList.toggle('open'));
  sidebar.querySelectorAll('a').forEach(link => {
    link.addEventListener('click', () => sidebar.classList.remove('open'));
  });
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

    currentProfile = { ...currentProfile, name: profile.name || '', email: profile.email || '' };
    updateGlobalProfile();
    const welcomeHeading = document.querySelector('.page-header h2');
    if (welcomeHeading && currentProfile.name) {
      welcomeHeading.textContent = `Welcome back, ${currentProfile.name}! Ready to grow today?`;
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
  let editingId = null;
  let skills = [];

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
      setApiStatus(list, '');
    } catch (error) {
      skills = [];
      render();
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
      await loadSkills();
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
  form.querySelector('[name="proficiency"]').value = 'beginner';
  loadSkills();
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
