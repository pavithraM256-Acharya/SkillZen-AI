const STORAGE_KEYS = {
  tasks: 'skillzen_tasks',
  skills: 'skillzen_skills',
  internships: 'skillzen_internships',
  planner: 'skillzen_planner',
  profile: 'skillzen_profile',
  chat: 'skillzen_chat'
};

const defaultTasks = [
  { id: 1, title: 'Data Structures Revision', description: 'Practice arrays, stacks and queues.', date: '2026-10-10', priority: 'High', completed: false },
  { id: 2, title: 'Python practice set', description: 'Solve 5 coding questions on loops and functions.', date: '2026-10-10', priority: 'Medium', completed: true },
  { id: 3, title: 'Prepare interview notes', description: 'Review OS and DBMS questions for mock interviews.', date: '2026-10-11', priority: 'High', completed: false },
  { id: 4, title: 'Read internship tips', description: 'Review resume and LinkedIn optimization notes.', date: '2026-10-12', priority: 'Low', completed: false }
];

const defaultSkills = [
  { name: 'Python', progress: 82, status: 'Strong' },
  { name: 'SQL & DBMS', progress: 74, status: 'Building' },
  { name: 'Data Structures', progress: 68, status: 'Learning' },
  { name: 'JavaScript', progress: 79, status: 'Progressing' },
  { name: 'Communication', progress: 88, status: 'Ready' }
];

const defaultInternships = [
  { id: 1, company: 'TCS NQT', role: 'Software Engineer Intern', date: '2026-09-05', deadline: '2026-10-22', status: 'Applied' },
  { id: 2, company: 'Infosys', role: 'Digital Specialist Engineer', date: '2026-09-12', deadline: '2026-10-18', status: 'Shortlisted' },
  { id: 3, company: 'Wipro', role: 'Project Engineer', date: '2026-09-18', deadline: '2026-10-24', status: 'Interview' },
  { id: 4, company: 'Accenture', role: 'Associate Software Engineer', date: '2026-09-22', deadline: '2026-10-28', status: 'Selected' }
];

const defaultPlanner = [
  { id: 1, topic: 'Python Arrays', subject: 'Python', hours: 2, complete: true },
  { id: 2, topic: 'DBMS Normalization', subject: 'DBMS', hours: 3, complete: false },
  { id: 3, topic: 'Heap & Tree Traversal', subject: 'DSA', hours: 2, complete: false },
  { id: 4, topic: 'JavaScript DOM', subject: 'Frontend', hours: 1, complete: true }
];

const defaultProfile = {
  name: 'Aarav Sharma',
  branch: 'Information Science',
  semester: '5th Semester',
  skills: ['Python', 'SQL', 'DSA', 'HTML/CSS', 'JavaScript'],
  interests: ['AI & ML', 'Web Development', 'Career Growth'],
  goal: 'Software Engineer / Full-Stack Developer',
  time: '8 hrs/week'
};

const defaultChat = [
  { sender: 'bot', text: 'Demo response: Your 30-day Python roadmap can focus on fundamentals, mini projects, and interview practice. I can help you build that next.' },
  { sender: 'user', text: 'Create a 30-day Python roadmap' },
  { sender: 'bot', text: 'Demo response: Week 1: basics • Week 2: functions and OOP • Week 3: projects • Week 4: interview prep.' }
];

function getStoredData(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (error) {
    return fallback;
  }
}

function saveStoredData(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function showToast(message) {
  let toast = document.getElementById('toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'toast';
    toast.className = 'toast';
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(showToast.timeoutId);
  showToast.timeoutId = setTimeout(() => toast.classList.remove('show'), 1800);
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
    if (href === fileName || (fileName === '' && href === 'index.html')) {
      link.classList.add('active');
    }
  });
}

function renderDashboard() {
  const tasks = getStoredData(STORAGE_KEYS.tasks, defaultTasks);
  const completed = tasks.filter(task => task.completed).length;
  const pending = tasks.length - completed;
  const studyHours = 18;
  const skills = getStoredData(STORAGE_KEYS.skills, defaultSkills);
  const internshipData = getStoredData(STORAGE_KEYS.internships, defaultInternships);
  const avgSkill = Math.round(skills.reduce((sum, item) => sum + item.progress, 0) / skills.length);
  const internshipProgress = Math.round((internshipData.filter(item => item.status === 'Selected').length / internshipData.length) * 100);

  const statMap = {
    totalTasks: tasks.length,
    completedTasks: completed,
    pendingTasks: pending,
    studyHours,
    skillsInProgress: skills.length,
    internshipApps: internshipData.length,
    placementProgress: 74,
    todayList: tasks.filter(item => !item.completed).slice(0, 4)
  };

  document.querySelectorAll('[data-metric]').forEach(el => {
    const key = el.dataset.metric;
    const value = statMap[key];
    if (value !== undefined) {
      el.textContent = value;
    }
  });

  const taskContainer = document.getElementById('today-task-list');
  if (taskContainer) {
    taskContainer.innerHTML = statMap.todayList.length ? statMap.todayList.map(task => `
      <div class="task-item ${task.completed ? 'done' : ''}">
        <button class="check" type="button" aria-label="Mark task complete"></button>
        <div class="task-main">
          <h4>${task.title}</h4>
          <p>${task.description}</p>
          <div class="task-meta">
            <span>${task.date}</span>
            <span class="priority-pill priority-${task.priority.toLowerCase()}">${task.priority}</span>
          </div>
        </div>
        <div class="actions-inline">
          <button class="icon-small" type="button" title="Edit">✏️</button>
          <button class="icon-small" type="button" title="Delete">🗑️</button>
        </div>
      </div>
    `).join('') : '<div class="empty-state">No tasks left for today.</div>';
  }

  const skillProgress = document.getElementById('skill-progress-overview');
  if (skillProgress) {
    skillProgress.innerHTML = skills.map(item => `
      <div class="progress-item">
        <div class="progress-meta">
          <strong>${item.name}</strong>
          <span>${item.progress}%</span>
        </div>
        <div class="progress-bar"><span style="width:${item.progress}%"></span></div>
      </div>
    `).join('');
  }

  const placementProgress = document.getElementById('placement-progress');
  if (placementProgress) {
    placementProgress.innerHTML = `
      <div class="progress-item">
        <div class="progress-meta">
          <strong>Placement readiness</strong>
          <span>${internshipProgress}%</span>
        </div>
        <div class="progress-bar"><span style="width:${internshipProgress}%"></span></div>
      </div>
    `;
  }

  const chart = document.getElementById('weekly-chart');
  if (chart) {
    const values = [42, 58, 73, 64, 82, 90, 76];
    const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    chart.innerHTML = values.map((value, index) => `
      <div class="bar-col">
        <div class="bar" style="height:${value}%"></div>
        <span class="bar-label">${labels[index]}</span>
      </div>
    `).join('');
  }

  const avgBox = document.getElementById('avg-skill-score');
  if (avgBox) avgBox.textContent = `${avgSkill}%`;
}

function initTasksPage() {
  const taskForm = document.getElementById('task-form');
  const taskList = document.getElementById('task-list');
  if (!taskForm || !taskList) return;

  function renderTasks() {
    const tasks = getStoredData(STORAGE_KEYS.tasks, defaultTasks);
    taskList.innerHTML = tasks.length ? tasks.map(task => `
      <div class="task-item ${task.completed ? 'done' : ''}" data-task-id="${task.id}">
        <button class="check" type="button" aria-label="Mark task complete" data-action="toggle" data-task-id="${task.id}"></button>
        <div class="task-main">
          <h4>${task.title}</h4>
          <p>${task.description}</p>
          <div class="task-meta">
            <span>${task.date}</span>
            <span class="priority-pill priority-${task.priority.toLowerCase()}">${task.priority}</span>
          </div>
        </div>
        <div class="actions-inline">
          <button class="icon-small" type="button" data-action="edit" data-task-id="${task.id}" title="Edit">✏️</button>
          <button class="icon-small" type="button" data-action="delete" data-task-id="${task.id}" title="Delete">🗑️</button>
        </div>
      </div>
    `).join('') : '<div class="empty-state">No tasks yet. Add your first task.</div>';
  }

  taskForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const formData = new FormData(taskForm);
    const title = formData.get('title').trim();
    const description = formData.get('description').trim();
    const date = formData.get('date');
    const priority = formData.get('priority');

    if (!title || !description || !date) {
      showToast('Please fill all task fields.');
      return;
    }

    const tasks = getStoredData(STORAGE_KEYS.tasks, defaultTasks);
    const task = {
      id: Date.now(),
      title,
      description,
      date,
      priority,
      completed: false
    };

    tasks.unshift(task);
    saveStoredData(STORAGE_KEYS.tasks, tasks);
    taskForm.reset();
    renderTasks();
    showToast('Task added successfully.');
  });

  taskList.addEventListener('click', (event) => {
    const target = event.target.closest('button');
    if (!target) return;

    const taskId = Number(target.dataset.taskId);
    const action = target.dataset.action;
    const tasks = getStoredData(STORAGE_KEYS.tasks, defaultTasks);

    if (action === 'toggle') {
      const task = tasks.find(item => item.id === taskId);
      if (task) {
        task.completed = !task.completed;
        saveStoredData(STORAGE_KEYS.tasks, tasks);
        renderTasks();
      }
    }

    if (action === 'delete') {
      const updated = tasks.filter(item => item.id !== taskId);
      saveStoredData(STORAGE_KEYS.tasks, updated);
      renderTasks();
      showToast('Task deleted.');
    }

    if (action === 'edit') {
      const task = tasks.find(item => item.id === taskId);
      if (!task) return;
      document.getElementById('task-title').value = task.title;
      document.getElementById('task-description').value = task.description;
      document.getElementById('task-date').value = task.date;
      document.getElementById('task-priority').value = task.priority;
      const index = tasks.findIndex(item => item.id === taskId);
      tasks.splice(index, 1);
      saveStoredData(STORAGE_KEYS.tasks, tasks);
      renderTasks();
      showToast('Task loaded for editing.');
    }
  });

  renderTasks();
}

function initPlannerPage() {
  const plannerForm = document.getElementById('planner-form');
  const plannerList = document.getElementById('planner-list');
  if (!plannerForm || !plannerList) return;

  function renderPlanner() {
    const items = getStoredData(STORAGE_KEYS.planner, defaultPlanner);
    plannerList.innerHTML = items.length ? items.map(item => `
      <div class="topic-item">
        <div class="task-main">
          <h4>${item.subject}: ${item.topic}</h4>
          <div class="task-meta">
            <span>${item.hours} hrs</span>
            <span>${item.complete ? 'Completed' : 'Pending'}</span>
          </div>
        </div>
        <div class="actions-inline">
          <button class="btn btn-secondary" type="button" data-action="toggle-plan" data-plan-id="${item.id}">${item.complete ? 'Undo' : 'Mark done'}</button>
        </div>
      </div>
    `).join('') : '<div class="empty-state">No study topics added yet.</div>';
  }

  plannerForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const formData = new FormData(plannerForm);
    const topic = formData.get('topic').trim();
    const subject = formData.get('subject').trim();
    const hours = Number(formData.get('hours')) || 1;
    if (!topic || !subject) {
      showToast('Please add a subject and topic.');
      return;
    }
    const items = getStoredData(STORAGE_KEYS.planner, defaultPlanner);
    items.unshift({ id: Date.now(), topic, subject, hours, complete: false });
    saveStoredData(STORAGE_KEYS.planner, items);
    plannerForm.reset();
    renderPlanner();
    showToast('Study topic added.');
  });

  plannerList.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action="toggle-plan"]');
    if (!button) return;
    const id = Number(button.dataset.planId);
    const items = getStoredData(STORAGE_KEYS.planner, defaultPlanner);
    const item = items.find(entry => entry.id === id);
    if (item) {
      item.complete = !item.complete;
      saveStoredData(STORAGE_KEYS.planner, items);
      renderPlanner();
    }
  });

  renderPlanner();
}

function initSkillsPage() {
  const skillForm = document.getElementById('skill-form');
  const skillList = document.getElementById('skill-list');
  if (!skillForm || !skillList) return;

  function renderSkills() {
    const skills = getStoredData(STORAGE_KEYS.skills, defaultSkills);
    skillList.innerHTML = skills.map(item => `
      <div class="skill-item">
        <div class="progress-meta">
          <strong>${item.name}</strong>
          <span>${item.progress}%</span>
        </div>
        <div class="progress-bar"><span style="width:${item.progress}%"></span></div>
        <div class="task-meta">
          <span>${item.status}</span>
          <button class="icon-small" type="button" data-action="skill-up" data-name="${item.name}" title="Boost progress">▲</button>
        </div>
      </div>
    `).join('');
  }

  skillForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const formData = new FormData(skillForm);
    const name = formData.get('skill-name').trim();
    const progress = Number(formData.get('skill-progress')) || 0;
    if (!name) {
      showToast('Skill name is required.');
      return;
    }
    const skills = getStoredData(STORAGE_KEYS.skills, defaultSkills);
    const index = skills.findIndex(item => item.name.toLowerCase() === name.toLowerCase());
    if (index >= 0) {
      skills[index].progress = Math.min(progress || skills[index].progress, 100);
      skills[index].status = progress >= 80 ? 'Strong' : (progress >= 60 ? 'Building' : 'Learning');
    } else {
      skills.push({ name, progress: Math.min(progress, 100), status: progress >= 80 ? 'Strong' : 'Learning' });
    }
    saveStoredData(STORAGE_KEYS.skills, skills);
    skillForm.reset();
    renderSkills();
    showToast('Skill updated.');
  });

  skillList.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action="skill-up"]');
    if (!button) return;
    const skills = getStoredData(STORAGE_KEYS.skills, defaultSkills);
    const item = skills.find(skill => skill.name === button.dataset.name);
    if (item) {
      item.progress = Math.min(item.progress + 5, 100);
      item.status = item.progress >= 80 ? 'Strong' : item.progress >= 60 ? 'Building' : 'Learning';
      saveStoredData(STORAGE_KEYS.skills, skills);
      renderSkills();
    }
  });

  renderSkills();
}

function initInternshipsPage() {
  const internshipForm = document.getElementById('internship-form');
  const internshipTable = document.getElementById('internship-table');
  const searchInput = document.getElementById('internship-search');
  const filterButtons = document.querySelectorAll('[data-filter]');
  if (!internshipForm || !internshipTable) return;

  function renderInternships(filter = 'All', query = '') {
    const items = getStoredData(STORAGE_KEYS.internships, defaultInternships);
    const filtered = items.filter(item => {
      const matchesFilter = filter === 'All' || item.status === filter;
      const matchesQuery = !query || `${item.company} ${item.role}`.toLowerCase().includes(query.toLowerCase());
      return matchesFilter && matchesQuery;
    });

    internshipTable.innerHTML = filtered.length ? `
      <table class="app-table">
        <thead>
          <tr>
            <th>Company</th>
            <th>Role</th>
            <th>Applied</th>
            <th>Deadline</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          ${filtered.map(item => `
            <tr>
              <td>${item.company}</td>
              <td>${item.role}</td>
              <td>${item.date}</td>
              <td>${item.deadline}</td>
              <td><span class="status-badge status-${item.status.toLowerCase()}">${item.status}</span></td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    ` : '<div class="empty-state">No internship matches your current filter.</div>';
  }

  internshipForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const formData = new FormData(internshipForm);
    const company = formData.get('company').trim();
    const role = formData.get('role').trim();
    const date = formData.get('date');
    const deadline = formData.get('deadline');
    const status = formData.get('status');
    if (!company || !role || !date || !deadline) {
      showToast('Please complete all internship fields.');
      return;
    }
    const items = getStoredData(STORAGE_KEYS.internships, defaultInternships);
    items.unshift({ id: Date.now(), company, role, date, deadline, status });
    saveStoredData(STORAGE_KEYS.internships, items);
    internshipForm.reset();
    renderInternships();
    showToast('Internship added.');
  });

  filterButtons.forEach(button => {
    button.addEventListener('click', () => {
      filterButtons.forEach(btn => btn.classList.remove('btn-primary'));
      button.classList.add('btn-primary');
      renderInternships(button.dataset.filter, searchInput.value.trim());
    });
  });

  searchInput.addEventListener('input', (event) => {
    const activeFilter = document.querySelector('[data-filter].btn-primary')?.dataset.filter || 'All';
    renderInternships(activeFilter, event.target.value.trim());
  });

  renderInternships();
}

function initProfilePage() {
  const form = document.getElementById('profile-form');
  const profileData = getStoredData(STORAGE_KEYS.profile, defaultProfile);
  if (!form) return;

  form.querySelector('[name="name"]').value = profileData.name;
  form.querySelector('[name="branch"]').value = profileData.branch;
  form.querySelector('[name="semester"]').value = profileData.semester;
  form.querySelector('[name="goal"]').value = profileData.goal;
  form.querySelector('[name="time"]').value = profileData.time;

  const displayName = document.getElementById('profile-display-name');
  const displayBranch = document.getElementById('profile-display-branch');
  const displayGoal = document.getElementById('profile-display-goal');
  const displayTime = document.getElementById('profile-display-time');
  const skillChips = document.getElementById('skill-chips');

  if (displayName) displayName.textContent = profileData.name;
  if (displayBranch) displayBranch.textContent = `${profileData.branch} • ${profileData.semester}`;
  if (displayGoal) displayGoal.textContent = profileData.goal;
  if (displayTime) displayTime.textContent = profileData.time;
  if (skillChips) skillChips.innerHTML = profileData.skills.map(skill => `<span class="skill-chip">${skill}</span>`).join('');

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const formData = new FormData(form);
    const nextProfile = {
      name: formData.get('name').trim() || profileData.name,
      branch: formData.get('branch').trim() || profileData.branch,
      semester: formData.get('semester').trim() || profileData.semester,
      skills: (formData.get('skills').trim() || profileData.skills.join(', ')).split(',').map(item => item.trim()).filter(Boolean),
      interests: (formData.get('interests').trim() || profileData.interests.join(', ')).split(',').map(item => item.trim()).filter(Boolean),
      goal: formData.get('goal').trim() || profileData.goal,
      time: formData.get('time').trim() || profileData.time
    };
    saveStoredData(STORAGE_KEYS.profile, nextProfile);
    if (displayName) displayName.textContent = nextProfile.name;
    if (displayBranch) displayBranch.textContent = `${nextProfile.branch} • ${nextProfile.semester}`;
    if (displayGoal) displayGoal.textContent = nextProfile.goal;
    if (displayTime) displayTime.textContent = nextProfile.time;
    if (skillChips) skillChips.innerHTML = nextProfile.skills.map(skill => `<span class="skill-chip">${skill}</span>`).join('');
    showToast('Profile updated.');
  });
}

function initAnalyticsPage() {
  const cards = document.querySelectorAll('[data-analytics]');
  if (!cards.length) return;
  const tasks = getStoredData(STORAGE_KEYS.tasks, defaultTasks);
  const skills = getStoredData(STORAGE_KEYS.skills, defaultSkills);
  const internships = getStoredData(STORAGE_KEYS.internships, defaultInternships);
  const completed = tasks.filter(task => task.completed).length;
  const completionRate = Math.round((completed / tasks.length) * 100) || 0;
  const avgSkill = Math.round(skills.reduce((sum, item) => sum + item.progress, 0) / skills.length);
  const selected = internships.filter(item => item.status === 'Selected').length;

  const metrics = {
    weeklyHours: 28,
    completionRate,
    skillProgress: avgSkill,
    applications: internships.length,
    placementReadiness: 74
  };

  cards.forEach(card => {
    const key = card.dataset.analytics;
    if (metrics[key] !== undefined) {
      card.textContent = `${metrics[key]}%`;
    }
  });

  const chartBars = document.getElementById('analytics-chart');
  if (chartBars) {
    const values = [32, 45, 52, 68, 61, 78, 86];
    chartBars.innerHTML = values.map(value => `<div class="bar-col"><div class="bar" style="height:${value}%"></div><span class="bar-label">${value}%</span></div>`).join('');
  }

  const summaryList = document.getElementById('analytics-summary');
  if (summaryList) {
    summaryList.innerHTML = `
      <div class="mini-stat"><span>Weekly study hours</span><strong>28h</strong></div>
      <div class="mini-stat"><span>Completion rate</span><strong>${completionRate}%</strong></div>
      <div class="mini-stat"><span>Selected internships</span><strong>${selected}</strong></div>
    `;
  }
}

function initAssistantPage() {
  const form = document.getElementById('assistant-form');
  const input = document.getElementById('assistant-input');
  const chatBox = document.getElementById('assistant-chat');
  const suggestions = document.querySelectorAll('.suggestion-tag');
  if (!form || !input || !chatBox) return;

  function renderChat() {
    const messages = getStoredData(STORAGE_KEYS.chat, defaultChat);
    chatBox.innerHTML = messages.map(message => `
      <div class="chat-message ${message.sender === 'user' ? 'user' : 'bot'}">
        <span class="author">${message.sender === 'user' ? 'You' : 'SkillZen AI Demo'}</span>
        <div>${message.text}</div>
      </div>
    `).join('');
    chatBox.scrollTop = chatBox.scrollHeight;
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    const messages = getStoredData(STORAGE_KEYS.chat, defaultChat);
    messages.push({ sender: 'user', text });
    const demoReply = `Demo response: Based on your current progress, I recommend focusing on ${text.toLowerCase().includes('python') ? 'Python fundamentals and project practice' : 'priority topics and consistency'} this week.`;
    messages.push({ sender: 'bot', text: demoReply });
    saveStoredData(STORAGE_KEYS.chat, messages);
    input.value = '';
    renderChat();
  });

  suggestions.forEach(button => {
    button.addEventListener('click', () => {
      input.value = button.dataset.prompt || button.textContent.trim();
      form.dispatchEvent(new Event('submit'));
    });
  });

  renderChat();
}

document.addEventListener('DOMContentLoaded', () => {
  activateNavigation();
  initSidebar();
  renderDashboard();
  initTasksPage();
  initPlannerPage();
  initSkillsPage();
  initInternshipsPage();
  initProfilePage();
  initAnalyticsPage();
  initAssistantPage();
});
