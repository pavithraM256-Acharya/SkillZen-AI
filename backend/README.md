# SkillZen AI Flask Backend

The backend exposes JSON REST APIs on the `/api` path. It uses MySQL, Flask sessions, password hashing, CSRF protection for state-changing requests, and parameterized SQL queries.

## Setup

If `.env` does not exist yet, copy `.env.example` to `.env`. If it already exists, preserve its current settings and add or update only the required values. Update the MySQL settings, start MySQL, then run:

```powershell
cd "C:\Users\PAVITHRA M\Desktop\Programs🗃️\Projects💻\SkillZen-AI"
.\venv\Scripts\python.exe -m pip install -r backend\requirements.txt
Get-Content backend\schema.sql | mysql -u root -p
.\venv\Scripts\python.exe -m backend.app
```

The API runs at `http://127.0.0.1:5000`.

Serve the frontend separately from the repository root in another terminal:

```powershell
.\venv\Scripts\python.exe -m http.server 5500 --bind 127.0.0.1
```

Open `http://127.0.0.1:5500/register.html` (or use VS Code Live Server on port 5500). Do not open the HTML file directly with a `file://` URL. Check `http://127.0.0.1:5000/api/health` before registering; it reports whether MySQL is connected. A connection error means the Flask API is not reachable, while a database error response means Flask is reachable but its MySQL operation failed.

## Main endpoints

| Area | Base path | Operations |
|---|---|---|
| Authentication | `/api/auth` | CSRF, register, login, logout, current user |
| Profile | `/api/profile` | Get and save profile |
| Tasks | `/api/tasks` | List, create, get, update, patch, delete, update status |
| Study planner | `/api/planner` | List, create, get, update, delete |
| Skills | `/api/skills` | Tracked-skill CRUD; `GET /explorer` returns the curated catalogue and authenticated student's skill-gap analysis |
| Internships | `/api/internships` | List, create, update, delete |
| Placement | `/api/placement` | Existing tracker CRUD and curated practice; timed mock tests, student-scoped history, and performance analysis |
| Notifications | `/api/notifications` | List, generate reminders, mark read |
| Analytics | `/api/analytics` | Dashboard, progress history, create snapshot |
| Career prediction | `/api/career/predict` | Predict a career domain from the authenticated student's saved profile and skills |
| AI assistant | `/api/assistant` | Authenticated Gemini chat and student-specific conversation history |

State-changing requests require an `X-CSRF-Token` header whose value comes from `GET /api/auth/csrf`. Authentication is session-based; CORS credentials must be enabled by the client.

Placement practice is served from curated application data and requires the authenticated session. `GET /api/placement/practice/questions?section=aptitude|technical` supports optional `category` and `difficulty` filters and never returns answer keys. Submit an option with `POST /api/placement/practice/answers` using `{"question_id":"...","answer":"A"}`; grading and explanations come from the backend, and the request requires CSRF protection. `GET /api/placement/practice/coding` supports `language` and `difficulty` filters; its sample solutions are instructional content and student code is never executed. `GET /api/placement/practice/interviews` supports `track` and `category` filters. Practice content is not persisted and does not change placement-tracker records or scores.

Timed mock tests reuse the aptitude and technical MCQ bank. Start an attempt with `POST /api/placement/mock-tests/start` and `{"test_category":"Mixed","difficulty":"Easy","duration_seconds":600}`; supported durations are 300, 600, 900, and 1,200 seconds. The API selects the questions and stores a protected question-and-answer snapshot, but returns only public question data while the attempt is active. Save each selected option with `POST /api/placement/mock-tests/<attempt_id>/answers` and `{"answers":[{"question_id":"...","answer":"A"}]}`; the server validates ownership, question membership, and expiry before saving. Finish with an empty JSON object at `POST /api/placement/mock-tests/<attempt_id>/submit`; the server grades only its saved answers and records unanswered questions. A late submission is finalized as expired, retaining only answers saved before the server-side deadline. `GET /api/placement/mock-tests/<attempt_id>` resumes an owned active test or reviews a finished attempt. `GET /api/placement/mock-tests/history` lists the authenticated student's attempts; `/history/<attempt_id>` provides review details. `GET /api/placement/mock-tests/performance` calculates score, category and trend statistics from saved completed or expired attempts. Every mock-test endpoint requires the authenticated session; state-changing calls also require the CSRF header.

Fresh databases get `placement_mock_attempts` from `backend\schema.sql`. For an existing database, apply the additive, rerunnable migration with the existing MySQL connection settings:

```powershell
Get-Content backend\migrations\002_create_placement_mock_attempts.sql | mysql -u YOUR_MYSQL_USER -p YOUR_MYSQL_DATABASE
```

The migration creates only the student-scoped attempts table. It preserves existing placement records and stores a JSON snapshot for later answer review; no student-submitted code is executed.

## Gemini-powered student assistant

The assistant uses the official `google-genai` Python SDK with the stable `gemini-3.5-flash-lite` model through the stateless `models.generate_content` API; the application, not Google-side interaction sessions, owns persistent history. Gemini requests have a 30-second per-attempt timeout and at most one short exponential-backoff retry for transient timeouts and 5xx responses. After a primary 5xx response (500, 502, 503, or 504), SDK timeout, or connection failure, the backend makes one bounded attempt using `gemini-3.8-flash`. Both models are documented as available on the free tier; model-list access and real text generation have been checked for the configured key. The backend does not fall back on 429 quota/rate-limit responses, enable billing, or use a paid model. Both models remain subject to project-specific free-tier quotas and temporary service availability; check the project's active model limits and service status in AI Studio. Set `GEMINI_API_KEY` in the repository-root `.env` file; the key is read only by Flask and is never sent to or returned by the browser. Fresh databases get the student-scoped `assistant_messages` table from `backend\schema.sql`. For an existing database created before Phase 6, apply the safe incremental migration below. Existing chat rows are isolated by the authenticated student ID; `GET /api/assistant/history` reads the most recent 100, and `DELETE /api/assistant/history` clears only that student's rows.

### Upgrade an existing database

From the repository root, apply the create-only, rerunnable migration to the database selected by your existing `MYSQL_DATABASE` setting. Replace the two MySQL command arguments with the corresponding existing `MYSQL_USER` and `MYSQL_DATABASE` values; enter the password only at the prompt:

```powershell
Get-Content backend\migrations\001_create_assistant_messages.sql | mysql -u YOUR_MYSQL_USER -p YOUR_MYSQL_DATABASE
```

This migration creates only `assistant_messages`, including its student foreign key and student-scoped index. It does not drop, recreate, or alter existing student data. `backend\schema.sql` already includes the same table definition for fresh installs.

To configure the key, create one in Google AI Studio, then add `GEMINI_API_KEY=your-key` to the existing repository-root `.env` file without replacing its other settings. Restart Flask after editing it; do not paste the key into chat, frontend files, or source control.

`POST /api/assistant/chat` accepts `{"message":"..."}` (up to 4,000 characters), requires the authenticated session and CSRF header, and returns generated text plus the saved user/assistant messages. The backend includes only relevant profile/skill data and, when the question asks about them, the student's own pending plans/tasks, internship applications, placement preparation, or existing ML prediction. It rejects credential-shaped messages and redacts credential-shaped profile values. The stateless GenerateContent request does not create a server-side conversation record; Google Gemini still processes the prompt and relevant context, and Google's free-tier data-use terms and project/model quotas apply. Free-tier quotas can vary by account, project, region and model and can change; verify the active limits in Google AI Studio. This integration does not enable paid billing.

The application returns a configuration error when `GEMINI_API_KEY` is missing, a separate rate-limit response on HTTP 429, and user-safe service/timeout errors for Gemini outages. A real model response requires a valid key and available quota. Never commit `.env`; keep the placeholder in `.env.example`.

## Career-domain model

The labelled dataset is `backend/data/career_domain_training.csv`. All 110 records are synthetic demonstration examples authored for this project; they are not sourced student records or career outcomes. The `source` column marks each record as `synthetic_demo`, and the classifier refuses unmarked or unsupported labels.

Train and evaluate the model after installing requirements:

```powershell
.\venv\Scripts\python.exe -m backend.ml.train_career_model
```

The script uses a stratified 75/25 train/test split (`random_state=42`), prints accuracy and a per-domain classification report, then fits and saves the deployment pipeline at `backend/models/career_domain_pipeline.joblib`. The saved pipeline uses one-hot encoding for degree and department, TF-IDF text features for technical skills and interests, and a 300-tree Random Forest classifier. The Flask app loads that pipeline once and does not retrain it per request.

Recorded evaluation for the checked-in dataset: **110 synthetic records** (22 per domain), 82 training records and 28 held-out test records. Holdout accuracy was **1.00**; precision, recall and F1 were **1.00** for each domain (Cybersecurity support 6, Data Science & AI 5, Product & Project Management 6, Software Development 6, UI/UX Design 5). This perfect score reflects the small, deliberately class-distinct synthetic examples and is **not real-world accuracy or evidence of performance on students**. The model requires validation against representative, consented real-world labels before career or education decisions rely on it.

`GET /api/career/predict` requires the existing authenticated session. It reads degree, department, profile technical skills and interests, plus tracked skills, from MySQL; it does not use a student's stated career goal as an input. An empty profile/skills record returns HTTP 400 with instructions to add usable information. The JSON `data` contains `predicted_domain`, its estimated `probability`, all domain probabilities in descending order, `training_data`, and a notice that estimates are not guarantees. A missing or unreadable model returns HTTP 503; run the training command to create it.

Example response:

```json
{
  "data": {
    "predicted_domain": "Software Development",
    "probability": 0.82,
    "probabilities": [
      { "domain": "Software Development", "probability": 0.82 },
      { "domain": "Data Science & AI", "probability": 0.11 },
      { "domain": "Cybersecurity", "probability": 0.04 },
      { "domain": "UI/UX Design", "probability": 0.02 },
      { "domain": "Product & Project Management", "probability": 0.01 }
    ],
    "training_data": "synthetic_demo",
    "notice": "These are model estimates, not guarantees. The model was trained on synthetic demonstration records and is not validated on real student outcomes."
  }
}
```

## Testing

From the repository root, run the backend unit and route regression tests with:

```powershell
.\venv\Scripts\python.exe -m unittest discover -s backend\tests -v
```

The tests cover authentication and CSRF behavior, feature API contracts, student scoping, placement practice and mock-test scoring, AI-service failure handling, and career-model training. Most route tests use isolated Flask test clients and mocked database cursors; use a configured MySQL/MariaDB database for live persistence and migration verification. The tests do not reset the database.
