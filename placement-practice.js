(() => {
  const escapeHtml = value => {
    const element = document.createElement('span');
    element.textContent = value == null ? '' : String(value);
    return element.innerHTML;
  };

  async function getPracticeData(path) {
    if (!window.SkillZenAuth?.apiRequest) {
      throw new Error('The SkillZen API client is unavailable. Please refresh the page.');
    }
    const result = await window.SkillZenAuth.apiRequest(path);
    if (!result.ok) throw new Error(result.error);
    return result.payload?.data;
  }

  function setStatus(target, message, state = 'info') {
    target.innerHTML = `<p class="placement-status" role="status" data-state="${escapeHtml(state)}">${escapeHtml(message)}</p>`;
  }

  function initTabs() {
    const tabs = Array.from(document.querySelectorAll('[data-placement-tab]'));
    const panels = Array.from(document.querySelectorAll('.placement-tab-panel'));
    const activate = tab => {
      tabs.forEach(item => {
        const selected = item === tab;
        item.setAttribute('aria-selected', String(selected));
        item.tabIndex = selected ? 0 : -1;
      });
      panels.forEach(panel => {
        panel.hidden = panel.id !== tab.getAttribute('aria-controls');
      });
    };

    tabs.forEach((tab, index) => {
      tab.addEventListener('click', () => activate(tab));
      tab.addEventListener('keydown', event => {
        let nextIndex = index;
        if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
        else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
        else if (event.key === 'Home') nextIndex = 0;
        else if (event.key === 'End') nextIndex = tabs.length - 1;
        else return;
        event.preventDefault();
        tabs[nextIndex].focus();
        activate(tabs[nextIndex]);
      });
    });
  }

  function renderQuestions(target, questions) {
    if (!questions.length) {
      setStatus(target, 'No questions match these filters.');
      return;
    }
    target.innerHTML = questions.map(question => `
      <article class="placement-question-card">
        <div class="placement-question-meta">
          <span>${escapeHtml(question.category)}</span>
          <span>${escapeHtml(question.difficulty)}</span>
        </div>
        <h4>${escapeHtml(question.prompt)}</h4>
        <form class="placement-answer-form" data-question-id="${escapeHtml(question.id)}">
          <fieldset>
            <legend class="visually-hidden">Select an answer</legend>
            ${Object.entries(question.options).map(([choice, label]) => `
              <label class="placement-answer-option">
                <input type="radio" name="answer" value="${escapeHtml(choice)}" required />
                <span><strong>${escapeHtml(choice)}.</strong> ${escapeHtml(label)}</span>
              </label>
            `).join('')}
          </fieldset>
          <button class="btn btn-primary" type="submit">Submit answer</button>
          <div class="placement-feedback" role="status" hidden></div>
        </form>
      </article>
    `).join('');
  }

  function initMcqSection({ section, listId, categoryId, difficultyId }) {
    const target = document.getElementById(listId);
    const category = document.getElementById(categoryId);
    const difficulty = document.getElementById(difficultyId);
    if (!target || !category || !difficulty) return;

    const loadQuestions = async () => {
      const params = new URLSearchParams({ section });
      if (category.value) params.set('category', category.value);
      if (difficulty.value) params.set('difficulty', difficulty.value);
      setStatus(target, 'Loading questions...');
      try {
        const data = await getPracticeData(`/api/placement/practice/questions?${params}`);
        renderQuestions(target, data.questions);
      } catch (error) {
        setStatus(target, error.message || 'Could not load practice questions.', 'error');
      }
    };

    [category, difficulty].forEach(select => select.addEventListener('change', loadQuestions));
    target.addEventListener('submit', async event => {
      const form = event.target.closest('.placement-answer-form');
      if (!form) return;
      event.preventDefault();
      const selected = new FormData(form).get('answer');
      if (!selected) {
        form.reportValidity();
        return;
      }
      const button = form.querySelector('[type="submit"]');
      const feedback = form.querySelector('.placement-feedback');
      button.disabled = true;
      feedback.hidden = false;
      feedback.textContent = 'Checking your answer...';
      try {
        const result = await window.SkillZenAuth.apiRequest(
          '/api/placement/practice/answers',
          'POST',
          { question_id: form.dataset.questionId, answer: selected }
        );
        if (!result.ok) throw new Error(result.error);
        const grade = result.payload.data;
        feedback.className = `placement-feedback ${grade.correct ? 'is-correct' : 'is-incorrect'}`;
        feedback.innerHTML = `
          <strong>${grade.correct ? 'Correct!' : 'Not quite.'}</strong>
          <p>Correct answer: ${escapeHtml(grade.correct_answer)}</p>
          <p>${escapeHtml(grade.explanation)}</p>
        `;
        form.dataset.submitted = 'true';
        form.querySelectorAll('input').forEach(input => { input.disabled = true; });
        button.textContent = 'Answer submitted';
      } catch (error) {
        feedback.className = 'placement-feedback is-error';
        feedback.textContent = error.message || 'Could not submit this answer.';
        button.disabled = false;
      }
    });

    loadQuestions();
  }

  function renderCoding(target, questions) {
    if (!questions.length) {
      setStatus(target, 'No coding exercises match these filters.');
      return;
    }
    target.innerHTML = questions.map(question => `
      <article class="placement-question-card">
        <div class="placement-question-meta">
          <span>${escapeHtml(question.language)}</span>
          <span>${escapeHtml(question.difficulty)}</span>
        </div>
        <h4>${escapeHtml(question.title)}</h4>
        <p>${escapeHtml(question.description)}</p>
        <div class="placement-example-grid">
          <div><strong>Sample input</strong><pre>${escapeHtml(question.input_example)}</pre></div>
          <div><strong>Sample output</strong><pre>${escapeHtml(question.output_example)}</pre></div>
        </div>
        ${question.constraints ? `<p class="placement-constraints"><strong>Constraints:</strong> ${escapeHtml(question.constraints)}</p>` : ''}
        <details class="placement-answer-details">
          <summary>Show sample ${escapeHtml(question.language)} solution and explanation</summary>
          <pre><code>${escapeHtml(question.solution)}</code></pre>
          <p>${escapeHtml(question.explanation)}</p>
        </details>
      </article>
    `).join('');
  }

  function initCodingSection() {
    const target = document.getElementById('coding-question-list');
    const language = document.getElementById('coding-language');
    const difficulty = document.getElementById('coding-difficulty');
    if (!target || !language || !difficulty) return;
    const loadQuestions = async () => {
      const params = new URLSearchParams();
      if (language.value) params.set('language', language.value);
      if (difficulty.value) params.set('difficulty', difficulty.value);
      setStatus(target, 'Loading coding exercises...');
      try {
        const data = await getPracticeData(`/api/placement/practice/coding?${params}`);
        renderCoding(target, data.questions);
      } catch (error) {
        setStatus(target, error.message || 'Could not load coding exercises.', 'error');
      }
    };
    [language, difficulty].forEach(select => select.addEventListener('change', loadQuestions));
    loadQuestions();
  }

  function renderInterviews(target, questions) {
    if (!questions.length) {
      setStatus(target, 'No interview questions match these filters.');
      return;
    }
    target.innerHTML = questions.map(question => `
      <article class="placement-question-card">
        <div class="placement-question-meta"><span>${escapeHtml(question.track)}</span><span>${escapeHtml(question.category)}</span></div>
        <h4>${escapeHtml(question.question)}</h4>
        <details class="placement-answer-details">
          <summary>Expand sample answer and tips</summary>
          <p><strong>Educational sample answer</strong></p>
          <p>${escapeHtml(question.sample_answer)}</p>
          <p><strong>Answering tips</strong></p>
          <p>${escapeHtml(question.tips)}</p>
        </details>
      </article>
    `).join('');
  }

  function initInterviewSection() {
    const target = document.getElementById('interview-question-list');
    const track = document.getElementById('interview-track');
    const category = document.getElementById('interview-category');
    if (!target || !track || !category) return;

    const loadQuestions = async ({ resetCategory = false } = {}) => {
      if (resetCategory) category.value = '';
      const params = new URLSearchParams();
      if (track.value) params.set('track', track.value);
      if (category.value) params.set('category', category.value);
      setStatus(target, 'Loading interview questions...');
      try {
        const data = await getPracticeData(`/api/placement/practice/interviews?${params}`);
        const selected = category.value;
        const availableCategories = data.categories;
        category.innerHTML = '<option value="">All categories</option>' + availableCategories
          .map(item => `<option value="${escapeHtml(item)}">${escapeHtml(item)}</option>`)
          .join('');
        if (availableCategories.includes(selected)) category.value = selected;
        renderInterviews(target, data.questions);
      } catch (error) {
        setStatus(target, error.message || 'Could not load interview questions.', 'error');
      }
    };

    track.addEventListener('change', () => loadQuestions({ resetCategory: true }));
    category.addEventListener('change', loadQuestions);
    loadQuestions();
  }

  document.addEventListener('DOMContentLoaded', () => {
    initTabs();
    initMcqSection({
      section: 'aptitude',
      listId: 'aptitude-question-list',
      categoryId: 'aptitude-category',
      difficultyId: 'aptitude-difficulty'
    });
    initMcqSection({
      section: 'technical',
      listId: 'technical-question-list',
      categoryId: 'technical-category',
      difficultyId: 'technical-difficulty'
    });
    initCodingSection();
    initInterviewSection();
  });
})();
