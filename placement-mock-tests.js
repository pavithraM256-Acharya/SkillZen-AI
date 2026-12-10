(() => {
  const ACTIVE_ATTEMPT_KEY = 'skillzen_active_mock_attempt';
  const ANSWER_CHOICES = new Set(['A', 'B', 'C', 'D']);
  const escapeHtml = value => {
    const element = document.createElement('span');
    element.textContent = value == null ? '' : String(value);
    return element.innerHTML;
  };

  let activeAttempt = null;
  let currentQuestionIndex = 0;
  let selectedAnswers = {};
  let timerDeadline = 0;
  let timerHandle = null;
  let isSubmitting = false;
  let pendingAnswerSave = Promise.resolve(true);
  let answerSaveFailures = new Set();

  async function requestData(path, method = 'GET', payload) {
    if (!window.SkillZenAuth?.apiRequest) {
      throw new Error('The SkillZen API client is unavailable. Please refresh the page.');
    }
    const response = await window.SkillZenAuth.apiRequest(path, method, payload);
    if (!response.ok) throw new Error(response.error);
    return response.payload?.data;
  }

  function setStatus(target, message, state = 'info') {
    target.innerHTML = message
      ? `<p class="placement-status" role="status" data-state="${escapeHtml(state)}">${escapeHtml(message)}</p>`
      : '';
  }

  function formatDuration(seconds) {
    const minutes = Math.floor(seconds / 60);
    const remainder = seconds % 60;
    return remainder ? `${minutes}m ${remainder}s` : `${minutes}m`;
  }

  function formatTimestamp(value) {
    if (!value) return '—';
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleString();
  }

  function clearStoredAttempt(attemptId) {
    try {
      if (sessionStorage.getItem(ACTIVE_ATTEMPT_KEY) === String(attemptId)) {
        sessionStorage.removeItem(ACTIVE_ATTEMPT_KEY);
      }
    } catch (_error) {
      setStatus(
        document.getElementById('mock-test-status'),
        'The test is complete, but this browser could not clear its saved session state.',
        'error'
      );
    }
  }

  function updateQuestionNavigation() {
    const navigation = document.getElementById('mock-test-question-nav');
    const questions = activeAttempt.questions;
    navigation.innerHTML = questions.map((question, index) => {
      const answered = Boolean(selectedAnswers[question.id]);
      const current = index === currentQuestionIndex;
      return `
        <button class="mock-test-question-indicator${answered ? ' is-answered' : ''}${current ? ' is-current' : ''}"
          type="button" data-question-index="${index}" aria-label="Question ${index + 1}${answered ? ', answered' : ', unanswered'}"
          ${current ? 'aria-current="step"' : ''}>${index + 1}</button>
      `;
    }).join('');
    const answeredCount = Object.keys(selectedAnswers).length;
    document.getElementById('mock-test-progress').textContent =
      `Question ${currentQuestionIndex + 1} of ${questions.length} · ${answeredCount} answered · ${questions.length - answeredCount} unanswered`;
  }

  function renderCurrentQuestion() {
    const target = document.getElementById('mock-test-current-question');
    const question = activeAttempt.questions[currentQuestionIndex];
    if (!question) return;
    target.innerHTML = `
      <article class="placement-question-card">
        <div class="placement-question-meta">
          <span>${escapeHtml(question.category)}</span>
          <span>${escapeHtml(question.difficulty)}</span>
        </div>
        <h4>${escapeHtml(question.prompt)}</h4>
        <fieldset class="mock-test-options">
          <legend class="visually-hidden">Choose one answer</legend>
          ${Object.entries(question.options).map(([choice, label]) => `
            <label class="placement-answer-option">
              <input type="radio" name="mock-answer" value="${escapeHtml(choice)}"
                ${selectedAnswers[question.id] === choice ? 'checked' : ''} />
              <span><strong>${escapeHtml(choice)}.</strong> ${escapeHtml(label)}</span>
            </label>
          `).join('')}
        </fieldset>
      </article>
    `;
    target.querySelectorAll('input[name="mock-answer"]').forEach(input => {
      input.addEventListener('change', () => {
        selectedAnswers[question.id] = input.value;
        persistAnswers([{ question_id: question.id, answer: input.value }]);
        updateQuestionNavigation();
      });
    });
    document.getElementById('mock-test-previous').disabled = currentQuestionIndex === 0;
    document.getElementById('mock-test-next').disabled =
      currentQuestionIndex === activeAttempt.questions.length - 1;
    updateQuestionNavigation();
  }

  function showTestResults(attempt) {
    const results = document.getElementById('mock-test-results');
    const summary = document.getElementById('mock-test-result-summary');
    const review = document.getElementById('mock-test-result-review');
    const result = attempt.result;
    if (!result) {
      setStatus(
        document.getElementById('mock-test-status'),
        'This attempt has no result to review yet.',
        'error'
      );
      return;
    }
    document.getElementById('mock-test-session').hidden = true;
    document.getElementById('mock-test-config').hidden = false;
    const config = document.getElementById('mock-test-config');
    document.getElementById('mock-test-start-button').disabled =
      Number(config.dataset.questionCount) === 0;
    results.hidden = false;
    summary.innerHTML = `
      <div class="mock-test-result-summary">
        <div class="mock-test-stat"><span>Total questions</span><strong>${result.total_questions}</strong></div>
        <div class="mock-test-stat"><span>Correct</span><strong>${result.correct_answers}</strong></div>
        <div class="mock-test-stat"><span>Incorrect</span><strong>${result.incorrect_answers}</strong></div>
        <div class="mock-test-stat"><span>Unanswered</span><strong>${result.unanswered_questions}</strong></div>
        <div class="mock-test-stat"><span>Final score</span><strong>${result.score} / ${result.total_questions}</strong></div>
        <div class="mock-test-stat"><span>Percentage</span><strong>${Number(result.percentage).toFixed(2)}%</strong></div>
        <div class="mock-test-stat"><span>Time taken</span><strong>${formatDuration(result.time_taken_seconds)}</strong></div>
        <div class="mock-test-stat"><span>Status</span><strong>${escapeHtml(result.status)}</strong></div>
      </div>
    `;
    review.innerHTML = result.review.map((item, index) => `
      <article class="placement-question-card mock-test-review-card">
        <div class="placement-question-meta">
          <span>Question ${index + 1}</span>
          <span>${item.correct ? 'Correct' : item.selected_answer ? 'Incorrect' : 'Unanswered'}</span>
        </div>
        <h4>${escapeHtml(item.prompt)}</h4>
        <p><strong>Your answer:</strong> ${item.selected_answer
          ? `${escapeHtml(item.selected_answer)}. ${escapeHtml(item.selected_text)}`
          : 'Not answered'}</p>
        <p><strong>Correct answer:</strong> ${escapeHtml(item.correct_answer)}. ${escapeHtml(item.correct_text)}</p>
        <p>${escapeHtml(item.explanation)}</p>
      </article>
    `).join('');
    setStatus(document.getElementById('mock-test-status'), '');
  }

  function stopTimer() {
    if (timerHandle !== null) window.clearInterval(timerHandle);
    timerHandle = null;
  }

  function setQuestionControlsDisabled(disabled) {
    const submitButton = document.getElementById('mock-test-submit');
    submitButton.disabled = disabled;
    document.querySelectorAll('#mock-test-current-question input').forEach(input => {
      input.disabled = disabled;
    });
  }

  function renderTimer() {
    const timer = document.getElementById('mock-test-timer');
    const remaining = Math.max(0, Math.ceil((timerDeadline - Date.now()) / 1000));
    timer.textContent = `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}`;
    timer.classList.toggle('is-urgent', remaining <= 60);
    if (remaining === 0) {
      stopTimer();
      submitTest({ automatic: true });
    }
  }

  function startTimer(remainingMilliseconds) {
    stopTimer();
    timerDeadline = Date.now() + Math.max(0, remainingMilliseconds);
    renderTimer();
    if (remainingMilliseconds > 0) {
      timerHandle = window.setInterval(renderTimer, 1000);
    }
  }

  function renderActiveAttempt(attempt) {
    activeAttempt = attempt;
    if (attempt.status !== 'in_progress') {
      stopTimer();
      clearStoredAttempt(attempt.attempt_id);
      showTestResults(attempt);
      return;
    }
    const ids = new Set(attempt.questions.map(question => question.id));
    const savedAnswers = attempt.student_answers || {};
    selectedAnswers = Object.fromEntries(
      Object.entries(savedAnswers).filter(([id, answer]) =>
        ids.has(id) && ANSWER_CHOICES.has(answer)
      )
    );
    answerSaveFailures = new Set();
    currentQuestionIndex = 0;
    document.getElementById('mock-test-config').hidden = true;
    document.getElementById('mock-test-results').hidden = true;
    document.getElementById('mock-test-session').hidden = false;
    document.getElementById('mock-test-heading').textContent =
      `${attempt.test_category} · ${attempt.difficulty} · ${attempt.total_questions} questions`;
    try {
      sessionStorage.setItem(ACTIVE_ATTEMPT_KEY, String(attempt.attempt_id));
    } catch (_error) {
      setStatus(
        document.getElementById('mock-test-status'),
        'This browser could not preserve the active test across a refresh.',
        'error'
      );
    }
    renderCurrentQuestion();
    startTimer(attempt.remaining_milliseconds);
  }

  function persistAnswers(answers) {
    const operation = pendingAnswerSave.then(async () => {
      try {
        const saved = await requestData(
          `/api/placement/mock-tests/${activeAttempt.attempt_id}/answers`,
          'POST',
          { answers }
        );
        if (saved.status === 'completed' || saved.status === 'expired') {
          activeAttempt = saved;
          stopTimer();
          clearStoredAttempt(saved.attempt_id);
          showTestResults(saved);
          return false;
        }
        answers.forEach(item => answerSaveFailures.delete(item.question_id));
        if (answerSaveFailures.size === 0) {
          setStatus(document.getElementById('mock-test-status'), '');
        }
        return true;
      } catch (error) {
        answers.forEach(item => answerSaveFailures.add(item.question_id));
        setStatus(
          document.getElementById('mock-test-status'),
          error.message || 'An answer could not be saved. Retry before submitting.',
          'error'
        );
        return false;
      }
    });
    pendingAnswerSave = operation;
    return operation;
  }

  async function loadAvailability() {
    const form = document.getElementById('mock-test-config');
    const category = form.elements.test_category.value;
    const difficulty = form.elements.difficulty.value;
    const status = document.getElementById('mock-test-availability');
    const startButton = document.getElementById('mock-test-start-button');
    startButton.disabled = true;
    status.textContent = 'Checking available questions...';
    try {
      const sections = category === 'Mixed'
        ? ['aptitude', 'technical']
        : [category === 'Aptitude' ? 'aptitude' : 'technical'];
      const questionGroups = await Promise.all(sections.map(async section => {
        const params = new URLSearchParams({ section, difficulty });
        const data = await requestData(`/api/placement/practice/questions?${params}`);
        return data.questions;
      }));
      const questionCount = questionGroups.reduce((total, questions) => total + questions.length, 0);
      status.textContent = questionCount
        ? `${questionCount} question${questionCount === 1 ? '' : 's'} available for this test.`
        : 'No questions are available for this selection.';
      startButton.disabled = questionCount === 0;
      form.dataset.questionCount = String(questionCount);
    } catch (error) {
      status.textContent = error.message || 'Could not check the available questions.';
      status.dataset.state = 'error';
      form.dataset.questionCount = '0';
    }
  }

  async function submitTest({ automatic = false } = {}) {
    if (!activeAttempt || isSubmitting) return;
    if (!automatic && !window.confirm('Submit this mock test now? Unanswered questions will be marked unanswered.')) {
      return;
    }
    isSubmitting = true;
    stopTimer();
    setQuestionControlsDisabled(true);
    setStatus(
      document.getElementById('mock-test-status'),
      automatic ? 'Time is up. Submitting your test...' : 'Submitting your test...'
    );
    try {
      await pendingAnswerSave;
      if (activeAttempt.status !== 'in_progress') return;
      if (!automatic) {
        const allAnswers = Object.entries(selectedAnswers).map(([question_id, answer]) => ({
          question_id,
          answer
        }));
        if (allAnswers.length && !(await persistAnswers(allAnswers))) {
          setQuestionControlsDisabled(false);
          return;
        }
        if (answerSaveFailures.size > 0) {
          setStatus(
            document.getElementById('mock-test-status'),
            'Retry saving the marked answers before submitting.',
            'error'
          );
          setQuestionControlsDisabled(false);
          return;
        }
        if (activeAttempt.status !== 'in_progress') return;
      }
      const attempt = await requestData(
        `/api/placement/mock-tests/${activeAttempt.attempt_id}/submit`,
        'POST',
        {}
      );
      activeAttempt = attempt;
      clearStoredAttempt(attempt.attempt_id);
      showTestResults(attempt);
    } catch (error) {
      setStatus(
        document.getElementById('mock-test-status'),
        error.message || 'Could not submit the test. Try again.',
        'error'
      );
      setQuestionControlsDisabled(false);
    } finally {
      isSubmitting = false;
    }
  }

  async function loadAttempt(attemptId) {
    setStatus(document.getElementById('mock-test-status'), 'Loading mock test...');
    try {
      const attempt = await requestData(`/api/placement/mock-tests/${attemptId}`);
      renderActiveAttempt(attempt);
    } catch (error) {
      setStatus(
        document.getElementById('mock-test-status'),
        error.message || 'Could not load this mock test.',
        'error'
      );
    }
  }

  function renderHistory(attempts) {
    const target = document.getElementById('mock-test-history');
    if (!attempts.length) {
      setStatus(target, 'You have not taken any mock tests yet.');
      return;
    }
    target.innerHTML = attempts.map(attempt => `
      <article class="mock-test-history-item">
        <div>
          <strong>${escapeHtml(attempt.test_category)} · ${escapeHtml(attempt.difficulty)}</strong>
          <p>${escapeHtml(formatTimestamp(attempt.started_at))} · ${attempt.total_questions} questions</p>
          <p>Score: ${attempt.score}/${attempt.total_questions} · ${Number(attempt.percentage).toFixed(2)}%</p>
          <span class="mock-test-history-status">${escapeHtml(attempt.status.replace('_', ' '))}</span>
        </div>
        <button class="btn btn-secondary" type="button" data-review-attempt="${attempt.attempt_id}">
          ${attempt.status === 'in_progress' ? 'Resume' : 'Review'}
        </button>
      </article>
    `).join('');
  }

  async function loadHistory() {
    const target = document.getElementById('mock-test-history');
    setStatus(target, 'Loading mock test history...');
    try {
      const attempts = await requestData('/api/placement/mock-tests/history');
      renderHistory(attempts);
    } catch (error) {
      setStatus(target, error.message || 'Could not load mock test history.', 'error');
    }
  }

  function renderPerformance(data) {
    const target = document.getElementById('mock-test-performance');
    if (!data.total_tests) {
      setStatus(target, 'Complete a mock test to see your saved performance analysis.');
      return;
    }
    const trend = data.trend.direction === 'insufficient_data'
      ? 'Trend needs at least two completed or expired tests.'
      : `${data.trend.direction} by ${Math.abs(data.trend.delta_percentage).toFixed(2)} percentage points across recent attempts.`;
    const categoryRows = Object.entries(data.category_performance).map(([category, performance]) => `
      <div class="mock-test-stat">
        <span>${escapeHtml(category)} · ${performance.attempts} test${performance.attempts === 1 ? '' : 's'}</span>
        <strong>${performance.average_percentage === null ? '—' : `${Number(performance.average_percentage).toFixed(2)}%`}</strong>
      </div>
    `).join('');
    const recentRows = data.recent_performance.map(attempt => `
      <div class="mock-test-performance-bar">
        <span>${escapeHtml(attempt.test_category)} · ${escapeHtml(attempt.difficulty)} · ${escapeHtml(formatTimestamp(attempt.started_at))}</span>
        <div class="mock-test-performance-track" role="img" aria-label="${Number(attempt.percentage).toFixed(2)} percent">
          <div class="mock-test-performance-fill" style="width:${Math.max(0, Math.min(100, Number(attempt.percentage)))}%"></div>
        </div>
        <strong>${Number(attempt.percentage).toFixed(2)}%</strong>
      </div>
    `).join('');
    target.innerHTML = `
      <div class="mock-test-performance-stats">
        <div class="mock-test-stat"><span>Tests attempted</span><strong>${data.total_tests}</strong></div>
        <div class="mock-test-stat"><span>Average percentage</span><strong>${Number(data.average_percentage).toFixed(2)}%</strong></div>
        <div class="mock-test-stat"><span>Best percentage</span><strong>${Number(data.best_percentage).toFixed(2)}%</strong></div>
        <div class="mock-test-stat"><span>Average score</span><strong>${Number(data.average_score).toFixed(2)}</strong></div>
        <div class="mock-test-stat"><span>Best score</span><strong>${data.best_score}</strong></div>
      </div>
      <p class="mock-test-trend">${escapeHtml(trend)}</p>
      <h4>Category performance</h4>
      <div class="mock-test-category-stats">${categoryRows}</div>
      <h4>Recent test performance</h4>
      <div class="mock-test-performance-bars">${recentRows}</div>
    `;
  }

  async function loadPerformance() {
    const target = document.getElementById('mock-test-performance');
    setStatus(target, 'Loading saved performance...');
    try {
      renderPerformance(await requestData('/api/placement/mock-tests/performance'));
    } catch (error) {
      setStatus(target, error.message || 'Could not load performance analysis.', 'error');
    }
  }

  function init() {
    const config = document.getElementById('mock-test-config');
    if (!config) return;
    const status = document.getElementById('mock-test-status');
    const history = document.getElementById('mock-test-history');

    config.elements.test_category.addEventListener('change', loadAvailability);
    config.elements.difficulty.addEventListener('change', loadAvailability);
    document.getElementById('placement-tab-test-history').addEventListener('click', loadHistory);
    document.getElementById('placement-tab-performance').addEventListener('click', loadPerformance);
    config.addEventListener('submit', async event => {
      event.preventDefault();
      const startButton = document.getElementById('mock-test-start-button');
      startButton.disabled = true;
      setStatus(status, 'Starting your mock test...');
      try {
        const attempt = await requestData('/api/placement/mock-tests/start', 'POST', {
          test_category: config.elements.test_category.value,
          difficulty: config.elements.difficulty.value,
          duration_seconds: Number(config.elements.duration_seconds.value)
        });
        selectedAnswers = {};
        currentQuestionIndex = 0;
        renderActiveAttempt(attempt);
        setStatus(status, '');
      } catch (error) {
        setStatus(status, error.message || 'Could not start this mock test.', 'error');
        startButton.disabled = false;
      }
    });

    document.getElementById('mock-test-question-nav').addEventListener('click', event => {
      const button = event.target.closest('[data-question-index]');
      if (!button) return;
      currentQuestionIndex = Number(button.dataset.questionIndex);
      renderCurrentQuestion();
    });
    document.getElementById('mock-test-previous').addEventListener('click', () => {
      if (currentQuestionIndex > 0) {
        currentQuestionIndex -= 1;
        renderCurrentQuestion();
      }
    });
    document.getElementById('mock-test-next').addEventListener('click', () => {
      if (currentQuestionIndex < activeAttempt.questions.length - 1) {
        currentQuestionIndex += 1;
        renderCurrentQuestion();
      }
    });
    document.getElementById('mock-test-submit').addEventListener('click', () => submitTest());

    history.addEventListener('click', async event => {
      const button = event.target.closest('[data-review-attempt]');
      if (!button) return;
      if (
        activeAttempt?.status === 'in_progress'
        && Number(button.dataset.reviewAttempt) !== activeAttempt.attempt_id
      ) {
        setStatus(
          history,
          'Finish your active mock test before reviewing a different attempt.',
          'error'
        );
        return;
      }
      button.disabled = true;
      try {
        const attempt = await requestData(
          `/api/placement/mock-tests/history/${button.dataset.reviewAttempt}`
        );
        document.getElementById('placement-tab-mock-tests').click();
        renderActiveAttempt(attempt);
      } catch (error) {
        setStatus(history, error.message || 'Could not load this saved attempt.', 'error');
      } finally {
        button.disabled = false;
      }
    });

    loadAvailability();
    try {
      const activeId = sessionStorage.getItem(ACTIVE_ATTEMPT_KEY);
      if (activeId && /^\d+$/.test(activeId)) {
        loadAttempt(activeId);
      }
    } catch (_error) {
      setStatus(status, 'Could not restore a saved mock test in this browser.', 'error');
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
