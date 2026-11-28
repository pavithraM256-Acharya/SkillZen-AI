const STORAGE_KEYS = {
  tasks: 'skillzen_tasks',
  skills: 'skillzen_skills',
  internships: 'skillzen_internships',
  planner: 'skillzen_planner',
  profile: 'skillzen_profile',
  placement: 'skillzen_placement',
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

function makeId() {
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function todayString() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function getProfile() {
  return getStoredData(STORAGE_KEYS.profile, emptyProfile);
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

const DEFAULT_REMINDER_SETTINGS = {
  enabled: true,
  upcoming: true,
  incomplete: true,
  overdue: true,
  study: true
};

function getReminderSettings() {
  const stored = getStoredData(STORAGE_KEYS.reminderSettings, {});
  const saved = stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
  return Object.keys(DEFAULT_REMINDER_SETTINGS).reduce((settings, key) => {
    settings[key] = typeof saved[key] === 'boolean' ? saved[key] : DEFAULT_REMINDER_SETTINGS[key];
    return settings;
  }, {});
}

function dateDifferenceInDays(date, fromDate = todayString()) {
  const dateParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || '');
  const fromParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fromDate);
  if (!dateParts || !fromParts) return null;
  const target = Date.UTC(Number(dateParts[1]), Number(dateParts[2]) - 1, Number(dateParts[3]));
  const current = Date.UTC(Number(fromParts[1]), Number(fromParts[2]) - 1, Number(fromParts[3]));
  return Math.round((target - current) / 86400000);
}

function collectReminders() {
  const reminders = [];
  const today = todayString();
  getStoredData(STORAGE_KEYS.tasks).forEach(task => {
    if (task.completed || !task.date) return;
    const daysUntilDue = dateDifferenceInDays(task.date, today);
    if (daysUntilDue === null) return;
    const id = task.id || `${task.title}:${task.date}`;
    if (daysUntilDue > 0 && daysUntilDue <= 3) {
      reminders.push({
        key: `upcoming:${id}:${task.date}`,
        kind: 'upcoming',
        title: 'Deadline coming up',
        message: `${task.title} is due ${daysUntilDue === 1 ? 'tomorrow' : `in ${daysUntilDue} days`}.`,
        href: 'tasks.html'
      });
    } else if (daysUntilDue === 0) {
      reminders.push({
        key: `incomplete:${id}:${task.date}`,
        kind: 'incomplete',
        title: 'Task still incomplete',
        message: `${task.title} is due today.`,
        href: 'tasks.html'
      });
    } else if (daysUntilDue < 0) {
      reminders.push({
        key: `overdue:${id}:${task.date}`,
        kind: 'overdue',
        title: 'Overdue task',
        message: `${task.title} was due ${task.date}.`,
        href: 'tasks.html'
      });
    }
  });
  getStoredData(STORAGE_KEYS.planner).forEach(session => {
    if (session.completed || session.date !== today) return;
    const id = session.id || `${session.subject}:${session.topic}:${session.date}`;
    reminders.push({
      key: `study:${id}:${session.date}`,
      kind: 'study',
      title: 'Study session today',
      message: `${session.subject}: ${session.topic}`,
      href: 'planner.html'
    });
  });
  return reminders;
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

function refreshSmartNotifications() {
  const settings = getReminderSettings();
  const reminders = collectReminders().filter(reminder => settings.enabled && settings[reminder.kind]);
  const count = document.getElementById('notification-count');
  if (count) {
    count.textContent = reminders.length > 9 ? '9+' : String(reminders.length);
    count.hidden = reminders.length === 0;
  }

  const list = document.getElementById('notification-list');
  if (list) {
    list.innerHTML = reminders.length ? reminders.map(reminder => `
      <a class="notification-item notification-${reminder.kind}" href="${reminder.href}">
        <span class="notification-dot" aria-hidden="true"></span>
        <span class="notification-copy">
          <strong>${escapeHtml(reminder.title)}</strong>
          <span>${escapeHtml(reminder.message)}</span>
        </span>
      </a>
    `).join('') : `<div class="notification-empty">${settings.enabled ? 'You’re all caught up. No active reminders.' : 'Reminders are turned off. You can enable them below.'}</div>`;
  }

  const sent = getStoredData(STORAGE_KEYS.sentReminders, []);
  const sentKeys = new Set(Array.isArray(sent) ? sent : []);
  const newReminders = reminders.filter(reminder => !sentKeys.has(reminder.key));
  if (newReminders.length) {
    newReminders.forEach(reminder => {
      showReminderPopup(reminder);
      sentKeys.add(reminder.key);
    });
    saveStoredData(STORAGE_KEYS.sentReminders, Array.from(sentKeys).slice(-500));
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
      refreshSmartNotifications();
    });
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
  refreshSmartNotifications();
  window.setInterval(refreshSmartNotifications, 60000);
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

function renderDashboard() {
  if (!document.querySelector('[data-metric]')) return;
  const tasks = getStoredData(STORAGE_KEYS.tasks);
  const skills = getStoredData(STORAGE_KEYS.skills);
  const internships = getStoredData(STORAGE_KEYS.internships);
  const sessions = getStoredData(STORAGE_KEYS.planner);
  const placement = getStoredData(STORAGE_KEYS.placement);
  const profile = getProfile();

  const completedTasks = tasks.filter(task => task.completed).length;
  const studyHours = sessions.filter(session => session.completed).reduce((sum, session) => sum + (Number(session.duration) || 0), 0);
  const averageSkills = average(skills, 'progress');
  const placementProgress = placement.length ? average(placement, 'progress') : 0;

  const statMap = {
    totalTasks: tasks.length,
    completedTasks,
    pendingTasks: tasks.length - completedTasks,
    studyHours: Number(studyHours.toFixed(1)),
    skillsInProgress: skills.length,
    internshipApps: internships.length
  };
  document.querySelectorAll('[data-metric]').forEach(el => {
    if (statMap[el.dataset.metric] !== undefined) el.textContent = statMap[el.dataset.metric];
  });

  const dateElement = document.getElementById('current-date');
  if (dateElement) dateElement.textContent = new Date().toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric'
  });

  const welcomeHeading = document.querySelector('.page-header h2');
  if (welcomeHeading && profile.name) welcomeHeading.textContent = `Welcome back, ${profile.name}! Ready to grow today?`;

  const today = todayString();
  const todaysTasks = tasks.filter(task => task.date === today);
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
            <span class="priority-pill priority-${String(task.priority).toLowerCase()}">${escapeHtml(task.priority)}</span>
          </div>
        </div>
      </div>
    `).join('') : '<div class="empty-state">No tasks scheduled for today.</div>';
  }

  const skillProgress = document.getElementById('skill-progress-overview');
  if (skillProgress) {
    skillProgress.innerHTML = skills.length ? skills.slice(0, 5).map(item => `
      <div class="progress-item">
        <div class="progress-meta"><strong>${escapeHtml(item.name)}</strong><span>${item.progress}%</span></div>
        <div class="progress-bar"><span style="width:${item.progress}%"></span></div>
      </div>
    `).join('') : '<div class="empty-state">No skills added yet.</div>';
  }
  const avgSkill = document.getElementById('avg-skill-score');
  if (avgSkill) avgSkill.textContent = `${averageSkills}%`;

  const placementBox = document.getElementById('placement-progress');
  if (placementBox) {
    placementBox.innerHTML = `
      <div class="progress-item">
        <div class="progress-meta"><strong>Placement readiness</strong><span>${placementProgress}%</span></div>
        <div class="progress-bar"><span style="width:${placementProgress}%"></span></div>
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
      const hours = sessions.filter(session => session.completed && session.date === key)
        .reduce((sum, session) => sum + (Number(session.duration) || 0), 0);
      values.push(hours);
    }
    const max = Math.max(...values, 1);
    chart.innerHTML = values.map((value, index) => `
      <div class="bar-col">
        <div class="bar" style="height:${Math.round((value / max) * 100)}%" title="${value} hours"></div>
        <span class="bar-label">${labels[index]}</span>
      </div>
    `).join('');
  }
}

function initTasksPage() {
  const form = document.getElementById('task-form');
  const list = document.getElementById('task-list');
  if (!form || !list) return;
  let editingId = null;

  const render = () => {
    const search = (document.getElementById('task-search')?.value || '').trim().toLowerCase();
    const filter = document.querySelector('[data-task-filter].active')?.dataset.taskFilter || 'All';
    let tasks = getStoredData(STORAGE_KEYS.tasks);
    tasks = tasks.filter(task => {
      const matchesSearch = !search || `${task.title} ${task.description}`.toLowerCase().includes(search);
      const matchesFilter = filter === 'All' || (filter === 'Completed' ? task.completed : !task.completed);
      return matchesSearch && matchesFilter;
    });
    list.innerHTML = tasks.length ? tasks.map(task => `
      <div class="task-item ${task.completed ? 'done' : ''}" data-task-id="${task.id}">
        <button class="check" type="button" data-action="toggle" aria-label="${task.completed ? 'Mark incomplete' : 'Mark complete'}"></button>
        <div class="task-main">
          <h4>${escapeHtml(task.title)}</h4>
          <p>${escapeHtml(task.description || '')}</p>
          <div class="task-meta">
            <span>${escapeHtml(task.date || 'No due date')}</span>
            <span class="priority-pill priority-${String(task.priority).toLowerCase()}">${escapeHtml(task.priority)}</span>
          </div>
        </div>
        <div class="actions-inline">
          <button class="icon-small" type="button" data-action="edit" title="Edit">✏️</button>
          <button class="icon-small" type="button" data-action="delete" title="Delete">🗑️</button>
        </div>
      </div>
    `).join('') : '<div class="empty-state">No tasks match this view.</div>';
  };

  form.addEventListener('submit', event => {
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
    const tasks = getStoredData(STORAGE_KEYS.tasks);
    const wasEditing = Boolean(editingId);
    if (editingId) {
      const task = tasks.find(item => item.id === editingId);
      if (!task) return;
      Object.assign(task, { title, description, date, priority });
      editingId = null;
    } else {
      tasks.unshift({ id: makeId(), title, description, date, priority, completed: false });
    }
    saveStoredData(STORAGE_KEYS.tasks, tasks);
    refreshSmartNotifications();
    form.reset();
    form.querySelector('[type="submit"]').textContent = 'Add task';
    render();
    showToast(wasEditing ? 'Task updated.' : 'Task added.');
  });

  list.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const itemElement = button.closest('[data-task-id]');
    const id = itemElement?.dataset.taskId;
    const tasks = getStoredData(STORAGE_KEYS.tasks);
    const task = tasks.find(item => item.id === id);
    if (!task) return;
    const action = button.dataset.action;
    if (action === 'toggle') {
      task.completed = !task.completed;
      saveStoredData(STORAGE_KEYS.tasks, tasks);
      refreshSmartNotifications();
      render();
    } else if (action === 'delete') {
      saveStoredData(STORAGE_KEYS.tasks, tasks.filter(item => item.id !== id));
      refreshSmartNotifications();
      if (editingId === id) {
        editingId = null;
        form.reset();
      }
      render();
      showToast('Task deleted.');
    } else if (action === 'edit') {
      editingId = id;
      form.querySelector('[name="title"]').value = task.title;
      form.querySelector('[name="description"]').value = task.description || '';
      form.querySelector('[name="date"]').value = task.date || '';
      form.querySelector('[name="priority"]').value = task.priority;
      form.querySelector('[type="submit"]').textContent = 'Update task';
      form.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
  render();
}

function initPlannerPage() {
  const form = document.getElementById('planner-form');
  const list = document.getElementById('planner-list');
  if (!form || !list) return;
  let editingId = null;

  const render = () => {
    const items = getStoredData(STORAGE_KEYS.planner);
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
            <span>${item.duration} hour${Number(item.duration) === 1 ? '' : 's'}</span>
            <span>${item.completed ? 'Completed' : 'Upcoming'}</span>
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

  form.addEventListener('submit', event => {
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
    const items = getStoredData(STORAGE_KEYS.planner);
    if (editingId) {
      const item = items.find(entry => entry.id === editingId);
      if (item) Object.assign(item, { subject, topic, date, duration, goal });
      editingId = null;
    } else {
      items.unshift({ id: makeId(), subject, topic, date, duration, goal, completed: false });
    }
    saveStoredData(STORAGE_KEYS.planner, items);
    refreshSmartNotifications();
    form.reset();
    form.querySelector('[name="date"]').value = todayString();
    form.querySelector('[type="submit"]').textContent = 'Add study session';
    render();
    showToast('Study session saved.');
  });

  list.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const element = button.closest('[data-plan-id]');
    const id = element?.dataset.planId;
    const items = getStoredData(STORAGE_KEYS.planner);
    const item = items.find(entry => entry.id === id);
    if (!item) return;
    if (button.dataset.action === 'toggle-plan') item.completed = !item.completed;
    if (button.dataset.action === 'delete-plan') {
      saveStoredData(STORAGE_KEYS.planner, items.filter(entry => entry.id !== id));
      refreshSmartNotifications();
      render();
      showToast('Study session deleted.');
      return;
    }
    if (button.dataset.action === 'edit-plan') {
      editingId = id;
      form.querySelector('[name="subject"]').value = item.subject;
      form.querySelector('[name="topic"]').value = item.topic;
      form.querySelector('[name="date"]').value = item.date;
      form.querySelector('[name="duration"]').value = item.duration;
      form.querySelector('[name="goal"]').value = item.goal || '';
      form.querySelector('[type="submit"]').textContent = 'Update study session';
      form.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    saveStoredData(STORAGE_KEYS.planner, items);
    refreshSmartNotifications();
    render();
  });

  form.querySelector('[name="date"]').value = todayString();
  render();
}

function initProfilePage() {
  const form = document.getElementById('profile-form');
  if (!form) return;
  const profile = getProfile();
  form.querySelector('[name="name"]').value = profile.name || '';
  form.querySelector('[name="email"]').value = profile.email || '';
  form.querySelector('[name="college"]').value = profile.college || '';
  form.querySelector('[name="degree"]').value = profile.degree || '';
  form.querySelector('[name="department"]').value = profile.department || '';
  form.querySelector('[name="semester"]').value = profile.semester || '';
  form.querySelector('[name="skills"]').value = (profile.skills || []).join(', ');
  form.querySelector('[name="interests"]').value = (profile.interests || []).join(', ');
  form.querySelector('[name="goal"]').value = profile.goal || '';
  if (form.querySelector('[name="time"]')) form.querySelector('[name="time"]').value = profile.time || '';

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
  renderProfile(profile);

  form.addEventListener('submit', event => {
    event.preventDefault();
    const data = new FormData(form);
    const name = String(data.get('name') || '').trim();
    const email = String(data.get('email') || '').trim();
    const nextProfile = {
      name,
      email,
      college: String(data.get('college') || '').trim(),
      degree: String(data.get('degree') || '').trim(),
      department: String(data.get('department') || '').trim(),
      semester: String(data.get('semester') || '').trim(),
      skills: String(data.get('skills') || '').split(',').map(item => item.trim()).filter(Boolean),
      interests: String(data.get('interests') || '').split(',').map(item => item.trim()).filter(Boolean),
      goal: String(data.get('goal') || '').trim(),
      time: String(data.get('time') || '').trim()
    };
    if (!name) {
      showToast('Student name is required.', 'error');
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showToast('Enter a valid email address.', 'error');
      return;
    }
    saveStoredData(STORAGE_KEYS.profile, nextProfile);
    renderProfile(nextProfile);
    updateGlobalProfile();
    showToast('Profile updated.');
  });
}

function initPlacementPage() {
  const form = document.getElementById('placement-form');
  const list = document.getElementById('placement-list');
  if (!form || !list) return;
  let editingId = null;

  const render = () => {
    const items = getStoredData(STORAGE_KEYS.placement);
    const overall = average(items, 'progress');
    const overallElement = document.querySelector('[data-placement-overall]');
    if (overallElement) overallElement.textContent = `${overall}%`;
    list.innerHTML = items.length ? items.map(item => `
      <div class="progress-item" data-placement-id="${item.id}">
        <div class="progress-meta"><strong>${escapeHtml(item.category)}</strong><span>${item.progress}%</span></div>
        <div class="progress-bar"><span style="width:${item.progress}%"></span></div>
        ${item.note ? `<div class="task-meta"><span>${escapeHtml(item.note)}</span></div>` : ''}
        <div class="actions-inline" style="margin-top:8px;">
          <button class="icon-small" type="button" data-action="edit-placement" title="Edit">✏️</button>
          <button class="icon-small" type="button" data-action="delete-placement" title="Delete">🗑️</button>
        </div>
      </div>
    `).join('') : '<div class="empty-state">No placement preparation areas have been added.</div>';
  };

  form.addEventListener('submit', event => {
    event.preventDefault();
    const data = new FormData(form);
    const category = String(data.get('category') || '').trim();
    const progress = Number(data.get('progress'));
    const note = String(data.get('note') || '').trim();
    if (!category || Number.isNaN(progress) || progress < 0 || progress > 100) {
      showToast('Category and progress from 0 to 100 are required.', 'error');
      return;
    }
    const items = getStoredData(STORAGE_KEYS.placement);
    if (editingId) {
      const item = items.find(entry => entry.id === editingId);
      if (item) Object.assign(item, { category, progress, note });
      editingId = null;
    } else {
      items.unshift({ id: makeId(), category, progress, note });
    }
    saveStoredData(STORAGE_KEYS.placement, items);
    form.reset();
    form.querySelector('[name="progress"]').value = 0;
    form.querySelector('[type="submit"]').textContent = 'Save preparation';
    render();
    showToast('Placement preparation saved.');
  });

  list.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const id = button.closest('[data-placement-id]')?.dataset.placementId;
    const items = getStoredData(STORAGE_KEYS.placement);
    if (button.dataset.action === 'delete-placement') {
      saveStoredData(STORAGE_KEYS.placement, items.filter(item => item.id !== id));
      render();
      showToast('Preparation area deleted.');
      return;
    }
    const item = items.find(entry => entry.id === id);
    if (!item) return;
    editingId = id;
    form.querySelector('[name="category"]').value = item.category;
    form.querySelector('[name="progress"]').value = item.progress;
    form.querySelector('[name="note"]').value = item.note || '';
    form.querySelector('[type="submit"]').textContent = 'Update preparation';
  });

  render();
}

function initAnalyticsPage() {
  const chart = document.getElementById('analytics-chart');
  const summary = document.getElementById('analytics-summary');
  if (!chart && !summary && !document.querySelector('[data-analytics]')) return;
  const tasks = getStoredData(STORAGE_KEYS.tasks);
  const skills = getStoredData(STORAGE_KEYS.skills);
  const internships = getStoredData(STORAGE_KEYS.internships);
  const sessions = getStoredData(STORAGE_KEYS.planner);
  const placement = getStoredData(STORAGE_KEYS.placement);
  const completedTasks = tasks.filter(task => task.completed).length;
  const completionRate = tasks.length ? Math.round((completedTasks / tasks.length) * 100) : 0;
  const skillProgress = average(skills, 'progress');
  const studyHours = sessions.filter(session => session.completed).reduce((sum, session) => sum + (Number(session.duration) || 0), 0);
  const placementProgress = average(placement, 'progress');

  document.querySelectorAll('[data-analytics]').forEach(element => {
    const values = {
      completionRate,
      skillProgress,
      studyHours,
      placementProgress,
      applications: internships.length
    };
    if (values[element.dataset.analytics] !== undefined) {
      const value = values[element.dataset.analytics];
      element.textContent = element.dataset.analytics === 'studyHours' ? `${value}h` : `${value}%`;
      if (element.dataset.analytics === 'applications') element.textContent = String(value);
    }
  });

  if (chart) {
    const now = new Date();
    const values = [];
    const labels = [];
    for (let offset = 6; offset >= 0; offset--) {
      const date = new Date(now);
      date.setDate(now.getDate() - offset);
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      labels.push(date.toLocaleDateString('en-US', { weekday: 'short' }));
      values.push(sessions.filter(session => session.completed && session.date === key)
        .reduce((sum, session) => sum + (Number(session.duration) || 0), 0));
    }
    const max = Math.max(...values, 1);
    chart.innerHTML = values.map((value, index) => `
      <div class="bar-col">
        <div class="bar" style="height:${Math.round((value / max) * 100)}%" title="${value} hours"></div>
        <span class="bar-label">${labels[index]}</span>
      </div>
    `).join('');
  }
  if (summary) {
    summary.innerHTML = `
      <div class="mini-stat"><span>Completed study hours</span><strong>${studyHours}h</strong></div>
      <div class="mini-stat"><span>Task completion</span><strong>${completionRate}%</strong></div>
      <div class="mini-stat"><span>Applications</span><strong>${internships.length}</strong></div>
    `;
  }
}

function initAssistantPage() {
  const form = document.getElementById('assistant-form');
  const input = document.getElementById('assistant-input');
  const chat = document.getElementById('assistant-chat');
  if (!form || !input || !chat) return;

  const render = () => {
    const messages = getStoredData(STORAGE_KEYS.chat);
    chat.innerHTML = messages.length ? messages.map(message => `
      <div class="chat-message ${message.sender === 'user' ? 'user' : 'bot'}">
        <span class="author">${message.sender === 'user' ? 'You' : 'SkillZen AI'}</span>
        <div>${escapeHtml(message.text)}</div>
      </div>
    `).join('') : '<div class="empty-state">No conversation yet. Messages are stored locally.</div>';
    chat.scrollTop = chat.scrollHeight;
  };

  form.addEventListener('submit', event => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text) {
      showToast('Type a question before sending.', 'error');
      return;
    }
    const messages = getStoredData(STORAGE_KEYS.chat);
    messages.push({ sender: 'user', text, timestamp: new Date().toISOString() });
    saveStoredData(STORAGE_KEYS.chat, messages);
    input.value = '';
    render();
  });

  document.getElementById('clear-chat')?.addEventListener('click', () => {
    saveStoredData(STORAGE_KEYS.chat, []);
    render();
    showToast('Conversation cleared.');
  });
  document.querySelectorAll('.suggestion-tag').forEach(button => button.addEventListener('click', () => {
    input.value = button.dataset.prompt || button.textContent.trim();
    input.focus();
  }));
  render();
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

  const render = () => {
    const search = (document.getElementById('skill-search')?.value || '').trim().toLowerCase();
    let skills = getStoredData(STORAGE_KEYS.skills);
    if (search) skills = skills.filter(skill => `${skill.name} ${skill.category} ${skill.goal}`.toLowerCase().includes(search));
    list.innerHTML = skills.length ? skills.map(item => `
      <div class="skill-item" data-skill-id="${item.id}">
        <div class="progress-meta"><strong>${escapeHtml(item.name)}</strong><span>${item.progress}%</span></div>
        <div class="task-meta"><span>${escapeHtml(item.category)}</span><span>${escapeHtml(item.goal || 'No learning goal')}</span></div>
        <div class="progress-bar"><span style="width:${item.progress}%"></span></div>
        <div class="actions-inline" style="margin-top:12px;">
          <button class="icon-small" type="button" data-action="edit-skill" title="Edit">✏️</button>
          <button class="icon-small" type="button" data-action="delete-skill" title="Delete">🗑️</button>
        </div>
      </div>
    `).join('') : '<div class="empty-state">No skills match this view.</div>';
  };

  form.addEventListener('submit', event => {
    event.preventDefault();
    const data = new FormData(form);
    const name = String(data.get('name') || '').trim();
    const category = String(data.get('category') || '').trim();
    const progress = Number(data.get('progress'));
    const goal = String(data.get('goal') || '').trim();
    if (!name || !category || Number.isNaN(progress) || progress < 0 || progress > 100) {
      showToast('Skill name, category and a progress value from 0 to 100 are required.', 'error');
      return;
    }
    const skills = getStoredData(STORAGE_KEYS.skills);
    if (editingId) {
      const skill = skills.find(item => item.id === editingId);
      if (skill) Object.assign(skill, { name, category, progress, goal });
      editingId = null;
    } else if (skills.some(item => item.name.toLowerCase() === name.toLowerCase())) {
      showToast('That skill already exists. Edit its existing entry instead.', 'error');
      return;
    } else {
      skills.unshift({ id: makeId(), name, category, progress, goal });
    }
    saveStoredData(STORAGE_KEYS.skills, skills);
    form.reset();
    form.querySelector('[name="progress"]').value = 0;
    form.querySelector('[type="submit"]').textContent = 'Save skill';
    render();
    showToast('Skill saved.');
  });

  list.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const id = button.closest('[data-skill-id]')?.dataset.skillId;
    const skills = getStoredData(STORAGE_KEYS.skills);
    const item = skills.find(skill => skill.id === id);
    if (!item) return;
    if (button.dataset.action === 'delete-skill') {
      saveStoredData(STORAGE_KEYS.skills, skills.filter(skill => skill.id !== id));
      render();
      showToast('Skill deleted.');
    } else if (button.dataset.action === 'edit-skill') {
      editingId = id;
      form.querySelector('[name="name"]').value = item.name;
      form.querySelector('[name="category"]').value = item.category;
      form.querySelector('[name="progress"]').value = item.progress;
      form.querySelector('[name="goal"]').value = item.goal || '';
      form.querySelector('[type="submit"]').textContent = 'Update skill';
      form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });

  document.getElementById('skill-search')?.addEventListener('input', render);
  render();
}

function initInternshipsPage() {
  const form = document.getElementById('internship-form');
  const table = document.getElementById('internship-table');
  if (!form || !table) return;
  let editingId = null;

  const render = () => {
    const search = (document.getElementById('internship-search')?.value || '').trim().toLowerCase();
    const activeFilter = document.querySelector('[data-filter].active')?.dataset.filter || 'All';
    let items = getStoredData(STORAGE_KEYS.internships);
    items = items.filter(item => {
      const matchesSearch = !search || `${item.company} ${item.role}`.toLowerCase().includes(search);
      return matchesSearch && (activeFilter === 'All' || item.status === activeFilter);
    });
    table.innerHTML = items.length ? `
      <table class="app-table">
        <thead><tr><th>Company</th><th>Role</th><th>Applied</th><th>Deadline</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>${items.map(item => `
          <tr data-internship-id="${item.id}">
            <td>${escapeHtml(item.company)}</td><td>${escapeHtml(item.role)}</td>
            <td>${escapeHtml(item.date)}</td><td>${escapeHtml(item.deadline || '-')}</td>
            <td><span class="status-badge status-${String(item.status).toLowerCase()}">${escapeHtml(item.status)}</span></td>
            <td><div class="actions-inline">
              <button class="icon-small" type="button" data-action="edit-internship" title="Edit">✏️</button>
              <button class="icon-small" type="button" data-action="delete-internship" title="Delete">🗑️</button>
            </div></td>
          </tr>
        `).join('')}</tbody>
      </table>
    ` : '<div class="empty-state">No applications match this view.</div>';
  };

  form.addEventListener('submit', event => {
    event.preventDefault();
    const data = new FormData(form);
    const company = String(data.get('company') || '').trim();
    const role = String(data.get('role') || '').trim();
    const date = String(data.get('date') || '');
    const deadline = String(data.get('deadline') || '');
    const status = String(data.get('status') || 'Applied');
    if (!company || !role || !date) {
      showToast('Company, role and application date are required.', 'error');
      return;
    }
    const items = getStoredData(STORAGE_KEYS.internships);
    if (editingId) {
      const item = items.find(entry => entry.id === editingId);
      if (item) Object.assign(item, { company, role, date, deadline, status });
      editingId = null;
    } else {
      items.unshift({ id: makeId(), company, role, date, deadline, status });
    }
    saveStoredData(STORAGE_KEYS.internships, items);
    form.reset();
    form.querySelector('[name="date"]').value = todayString();
    form.querySelector('[type="submit"]').textContent = 'Add application';
    render();
    showToast('Internship application saved.');
  });

  table.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const id = button.closest('[data-internship-id]')?.dataset.internshipId;
    const items = getStoredData(STORAGE_KEYS.internships);
    if (button.dataset.action === 'delete-internship') {
      saveStoredData(STORAGE_KEYS.internships, items.filter(item => item.id !== id));
      render();
      showToast('Application deleted.');
      return;
    }
    const item = items.find(entry => entry.id === id);
    if (!item) return;
    editingId = id;
    form.querySelector('[name="company"]').value = item.company;
    form.querySelector('[name="role"]').value = item.role;
    form.querySelector('[name="date"]').value = item.date;
    form.querySelector('[name="deadline"]').value = item.deadline || '';
    form.querySelector('[name="status"]').value = item.status;
    form.querySelector('[type="submit"]').textContent = 'Update application';
    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  document.getElementById('internship-search')?.addEventListener('input', render);
  document.querySelectorAll('[data-filter]').forEach(button => button.addEventListener('click', () => {
    document.querySelectorAll('[data-filter]').forEach(item => item.classList.remove('active'));
    button.classList.add('active');
    render();
  }));
  form.querySelector('[name="date"]').value = todayString();
  render();
}
