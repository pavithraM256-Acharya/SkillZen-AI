# SkillZen AI

SkillZen AI is a student-focused web application for organizing study work and preparing for internships and placements. It combines a plain HTML/CSS/JavaScript frontend with a Flask REST API and a MySQL-compatible database.

## Features

- Student registration, login, profile management, and session-protected APIs.
- Dashboard statistics, tasks, study planning, notifications, and progress analytics.
- Skill Explorer with learning resources, mini-project suggestions, skill-gap analysis, and tracked progress.
- Placement preparation tracker, aptitude and technical MCQs, coding exercises, and interview questions.
- Timed mock tests with server-side scoring, answer review, history, and saved performance analysis.
- Career-domain predictions from a synthetic demonstration dataset.
- Optional Gemini-powered assistant. It requires a backend API key and a working Gemini project quota.

The career model uses synthetic examples and is not validated for real student outcomes. AI responses depend on the configured external service and its availability.

## Technology

- Frontend: HTML, CSS, vanilla JavaScript
- Backend: Python 3.10+, Flask, Flask-CORS
- Database: MySQL or MariaDB 10.4+
- Optional AI assistant: Google Gemini through the `google-genai` Python SDK

## Project layout

| Path | Contents |
|---|---|
| `*.html`, `styles.css`, `auth.js`, `script.js` | Frontend pages, shared styles, authentication client, and module workflows |
| `placement-practice.js`, `placement-mock-tests.js` | Placement practice and timed mock-test interfaces |
| `backend/app.py`, `backend/routes/` | Flask application, API blueprints, authentication, and feature endpoints |
| `backend/utils/` | Validation, serialization, database helpers, and curated practice data |
| `backend/schema.sql` | Create-only schema for a fresh database and any missing tables |
| `backend/migrations/` | Additive migrations for upgrading existing databases |
| `backend/tests/` | Automated backend tests |
| `backend/data/`, `backend/models/` | Synthetic career training data and the saved career model |

## Setup

### 1. Install requirements

Install Python 3.10 or later, MySQL 8 or MariaDB 10.4 or later, and the MySQL command-line client. From the repository root, create a virtual environment and install the backend dependencies:

```powershell
py -m venv venv
.\venv\Scripts\python.exe -m pip install -r backend\requirements.txt
```

### 2. Configure the environment

Create `.env` from `.env.example` if it does not exist. Keep any existing `.env` settings and update only the values needed for your setup:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Set a strong random `FLASK_SECRET_KEY` and configure `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, and `MYSQL_DATABASE`. The supplied schema defaults to the `skillzen_ai` database; keep that name or update the schema's `CREATE DATABASE` and `USE` statements to match your configuration. To use the AI assistant, also set `GEMINI_API_KEY`. Keep `.env` private and never commit real credentials.
The example uses `SESSION_COOKIE_SECURE=false` for local HTTP development; set it to `true` when serving the application over HTTPS in production.

### 3. Initialize the database

For a fresh database, run the schema from the repository root with a MySQL client:

```powershell
Get-Content backend\schema.sql | mysql -u YOUR_MYSQL_USER -p
```

For an existing installation, apply only migrations that are not already present. The migrations are create-only and preserve existing student records:

```powershell
Get-Content backend\migrations\001_create_assistant_messages.sql | mysql -u YOUR_MYSQL_USER -p YOUR_MYSQL_DATABASE
Get-Content backend\migrations\002_create_placement_mock_attempts.sql | mysql -u YOUR_MYSQL_USER -p YOUR_MYSQL_DATABASE
```

Enter the database password at the prompt; do not put it in a command or source file. For migrations, the database name passed to the MySQL client must match `MYSQL_DATABASE`.

### 4. Run the application

Start Flask in one terminal:

```powershell
.\venv\Scripts\python.exe -m backend.app
```

Serve the frontend from the repository root in another terminal:

```powershell
.\venv\Scripts\python.exe -m http.server 5500 --bind 127.0.0.1
```

Open `http://127.0.0.1:5500/register.html`. Do not open frontend pages using a `file://` URL. Check `http://127.0.0.1:5000/api/health` to verify Flask can connect to the configured database.

## API areas

All APIs are under `/api`. Authentication uses Flask sessions; state-changing API requests require the CSRF token from `/api/auth/csrf`.

| API | Main functionality |
|---|---|
| `/api/auth` | Registration, login, logout, current user, CSRF token |
| `/api/profile`, `/api/tasks`, `/api/planner` | Student profile, task management, study plans |
| `/api/skills` | Skill CRUD, catalogue, and student-specific skill-gap analysis |
| `/api/internships`, `/api/placement` | Internship tracking, placement tracker, curated practice, mock tests, history, and performance |
| `/api/notifications`, `/api/analytics` | Reminders, dashboard summaries, progress snapshots |
| `/api/career/predict` | Career-domain estimate using the saved synthetic-data model |
| `/api/assistant` | Optional Gemini chat and student-specific conversation history |

Detailed endpoint behavior and model/AI notes are in [backend/README.md](./backend/README.md).

## Tests and checks

Run the complete backend test suite from the repository root:

```powershell
.\venv\Scripts\python.exe -m unittest discover -s backend\tests -v
```

Optional syntax and patch checks:

```powershell
Get-ChildItem backend -Filter *.py -Recurse | ForEach-Object { .\venv\Scripts\python.exe -m py_compile $_.FullName }
node --check auth.js
node --check script.js
node --check placement-practice.js
node --check placement-mock-tests.js
git diff --check
```
