const SkillZenAuth = (() => {
  const backendHost = window.location.hostname || '127.0.0.1';
  const API_BASE = `http://${backendHost}:5000`;
  const REQUEST_TIMEOUT_MS = 10000;
  const ASSISTANT_TIMEOUT_MS = 90000;
  let csrfToken = null;
  let currentUser = null;
  let initializationPromise = null;

  async function parseResponse(response) {
    let payload = null;
    try {
      payload = await response.json();
    } catch (_error) {
      payload = null;
    }
    return {
      response,
      payload,
      ok: response.ok,
      error: payload?.error || `Request failed with HTTP ${response.status}.`
    };
  }

  async function request(path, options = {}) {
    const controller = new AbortController();
    const timeoutMs = path === '/api/assistant/chat' ? ASSISTANT_TIMEOUT_MS : REQUEST_TIMEOUT_MS;
    const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(`${API_BASE}${path}`, {
        ...options,
        credentials: 'include',
        signal: controller.signal,
        headers: {
          ...(options.headers || {})
        }
      });
      return parseResponse(response);
    } finally {
      window.clearTimeout(timeoutId);
    }
  }

  async function getCsrfToken() {
    const result = await request('/api/auth/csrf');
    if (!result.ok) throw new Error(result.error);
    csrfToken = result.payload.csrf_token;
    return csrfToken;
  }

  async function stateChangingRequest(path, payload, method = 'POST') {
    if (!csrfToken) await getCsrfToken();
    let result = await request(path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken
      },
      body: payload === undefined ? undefined : JSON.stringify(payload)
    });
    if (!result.ok && result.response.status === 403) {
      await getCsrfToken();
      result = await request(path, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken
        },
        body: payload === undefined ? undefined : JSON.stringify(payload)
      });
    }
    return result;
  }

  async function apiRequest(path, method = 'GET', payload) {
    if (method === 'GET' || method === 'HEAD') {
      return request(path, { method });
    }
    return stateChangingRequest(path, payload, method);
  }

  async function getProfile() {
    return request('/api/profile');
  }

  async function saveProfile(profile, method) {
    return stateChangingRequest('/api/profile', profile, method);
  }

  async function getCurrentUser() {
    const result = await request('/api/auth/me');
    if (result.ok) {
      currentUser = result.payload.data;
      return currentUser;
    }
    currentUser = null;
    return null;
  }

  async function register(name, email, password) {
    return stateChangingRequest('/api/auth/register', { name, email, password });
  }

  function clearNotificationPopupSession() {
    try {
      for (let index = sessionStorage.length - 1; index >= 0; index -= 1) {
        const key = sessionStorage.key(index);
        if (key && key.startsWith('skillzen_notification_popup_seen:')) {
          sessionStorage.removeItem(key);
        }
      }
    } catch (_error) {
      // Session storage is optional.
    }
  }

  async function login(email, password) {
    const result = await stateChangingRequest('/api/auth/login', { email, password });
    if (result.ok) clearNotificationPopupSession();
    return result;
  }

  async function logout() {
    const result = await stateChangingRequest('/api/auth/logout', {});
    if (result.ok) clearNotificationPopupSession();
    return result;
  }

  function showError(element, message) {
    if (!element) return;
    element.textContent = message;
    element.classList.add('show');
  }

  function clearError(element) {
    if (!element) return;
    element.textContent = '';
    element.classList.remove('show');
  }

  function showRegistrationSuccess() {
    const successBox = document.getElementById('auth-success');
    if (!successBox || new URLSearchParams(window.location.search).get('registered') !== '1') return;
    successBox.textContent = 'Your account was created successfully. Sign in with your registered email and password.';
    successBox.hidden = false;
    window.history.replaceState({}, '', window.location.pathname);
  }

  function setButtonBusy(button, busy, busyText) {
    if (!button) return;
    if (busy) {
      button.dataset.originalText = button.textContent;
      button.textContent = busyText;
      button.disabled = true;
    } else {
      button.textContent = button.dataset.originalText || button.textContent;
      button.disabled = false;
    }
  }

  function initLoginPage() {
    const form = document.getElementById('login-form');
    if (!form) return;
    const errorBox = document.getElementById('auth-error');
    const emailInput = form.elements.email;
    const passwordInput = form.elements.password;
    const submitButton = form.querySelector('[type="submit"]');
    showRegistrationSuccess();

    form.addEventListener('submit', async event => {
      event.preventDefault();
      clearError(errorBox);
      const email = emailInput.value.trim();
      const password = passwordInput.value;
      if (!email) {
        showError(errorBox, 'Enter your email address.');
        emailInput.focus();
        return;
      }
      if (!password) {
        showError(errorBox, 'Enter your password.');
        passwordInput.focus();
        return;
      }

      setButtonBusy(submitButton, true, 'Signing in...');
      try {
        const result = await login(email, password);
        if (!result.ok) {
          showError(errorBox, result.error);
          return;
        }
        const user = await getCurrentUser();
        if (user) {
          try {
            await getCsrfToken();
          } catch (_error) {
            // The authenticated session is enough to enter the dashboard.
          }
          window.location.replace('index.html');
          return;
        }
        showError(errorBox, 'Login succeeded, but the session could not be verified.');
      } catch (error) {
        showError(errorBox, error.name === 'AbortError'
          ? 'The server did not respond. Please check that the SkillZen API is running and try again.'
          : error.message === 'Failed to fetch'
            ? 'Could not reach the SkillZen API. Please check that the backend is running and try again.'
            : error.message || 'Could not connect to the server.');
      } finally {
        setButtonBusy(submitButton, false);
      }
    });
  }

  function initRegisterPage() {
    const form = document.getElementById('register-form');
    if (!form) return;
    const errorBox = document.getElementById('auth-error');
    const nameInput = form.elements.name;
    const emailInput = form.elements.email;
    const passwordInput = form.elements.password;
    const confirmInput = form.elements.confirmPassword;
    const submitButton = form.querySelector('[type="submit"]');

    form.addEventListener('submit', async event => {
      event.preventDefault();
      clearError(errorBox);
      const name = nameInput.value.trim();
      const email = emailInput.value.trim();
      const password = passwordInput.value;
      const confirmPassword = confirmInput.value;

      if (!name) {
        showError(errorBox, 'Enter your full name.');
        nameInput.focus();
        return;
      }
      if (!email) {
        showError(errorBox, 'Enter your email address.');
        emailInput.focus();
        return;
      }
      if (password.length < 10 || password.length > 128) {
        showError(errorBox, 'Password must contain between 10 and 128 characters.');
        passwordInput.focus();
        return;
      }
      if (password !== confirmPassword) {
        showError(errorBox, 'Passwords do not match.');
        confirmInput.focus();
        return;
      }

      setButtonBusy(submitButton, true, 'Creating account...');
      try {
        const result = await register(name, email, password);
        if (!result.ok) {
          showError(errorBox, result.error);
          return;
        }
        passwordInput.value = '';
        confirmInput.value = '';
        window.location.replace('login.html?registered=1');
      } catch (error) {
        showError(errorBox, error.name === 'AbortError'
          ? 'The server did not respond. Please check that the SkillZen API is running and try again.'
          : error.message === 'Failed to fetch'
            ? 'Could not reach the SkillZen API. Please check that the backend is running and try again.'
            : error.message || 'Could not connect to the server.');
      } finally {
        setButtonBusy(submitButton, false);
      }
    });
  }

  function updateProfileIdentity(user) {
    if (!user) return;
    document.querySelectorAll('.profile-pill .meta strong').forEach(element => {
      element.textContent = user.name;
    });
    document.querySelectorAll('.profile-pill .avatar').forEach(element => {
      element.textContent = user.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
    });
  }

  function installLogoutControl() {
    document.querySelectorAll('.profile-pill').forEach(profilePill => {
      if (profilePill.querySelector('.auth-logout')) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'auth-logout';
      button.textContent = 'Logout';
      button.addEventListener('click', async () => {
        button.disabled = true;
        try {
          await logout();
        } finally {
          window.location.replace('login.html');
        }
      });
      profilePill.appendChild(button);
    });
  }

  async function initialize() {
    const authPage = document.body.dataset.authPage;
    const savedTheme = (() => {
      try {
        return localStorage.getItem('skillzen_theme') === 'dark' ? 'dark' : 'light';
      } catch (_error) {
        return 'light';
      }
    })();
    document.documentElement.dataset.theme = savedTheme;
    if (authPage && !document.querySelector('.auth-theme-toggle')) {
      const themeButton = document.createElement('button');
      themeButton.type = 'button';
      themeButton.className = 'auth-theme-toggle';
      themeButton.setAttribute('aria-pressed', String(savedTheme === 'dark'));
      themeButton.setAttribute('aria-label', savedTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
      themeButton.innerHTML = savedTheme === 'dark'
        ? '<span aria-hidden="true">☀</span><span>Light</span>'
        : '<span aria-hidden="true">☾</span><span>Dark</span>';
      themeButton.addEventListener('click', () => {
        const nextTheme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
        document.documentElement.dataset.theme = nextTheme;
        try {
          localStorage.setItem('skillzen_theme', nextTheme);
        } catch (_error) {
          // Theme persistence is optional if browser storage is unavailable.
        }
        const isDark = nextTheme === 'dark';
        themeButton.setAttribute('aria-pressed', String(isDark));
        themeButton.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
        themeButton.innerHTML = isDark
          ? '<span aria-hidden="true">☀</span><span>Light</span>'
          : '<span aria-hidden="true">☾</span><span>Dark</span>';
      });
      document.body.appendChild(themeButton);
    }
    if (authPage) {
      initLoginPage();
      initRegisterPage();
    }
    try {
      const user = await getCurrentUser();
      if (authPage) {
        if (user) window.location.replace('index.html');
        return user;
      }
      if (!user) {
        window.location.replace('login.html');
        return null;
      }
      updateProfileIdentity(user);
      installLogoutControl();
      return user;
    } catch (_error) {
      if (!authPage) window.location.replace('login.html');
      return null;
    }
  }

  function init() {
    if (!initializationPromise) initializationPromise = initialize();
    return initializationPromise;
  }

  return {
    init,
    getProfile,
    saveProfile,
    getCurrentUser,
    apiRequest,
    logout
  };
})();

window.SkillZenAuth = SkillZenAuth;

document.addEventListener('DOMContentLoaded', () => {
  SkillZenAuth.init();
});
