# SkillZen AI Flask Backend

The backend exposes JSON REST APIs on the `/api` path. It uses MySQL, Flask sessions, password hashing, CSRF protection for state-changing requests, and parameterized SQL queries.

## Setup

Copy `.env.example` to `.env`, update the MySQL values, start MySQL, then run:

```powershell
cd "C:\Users\PAVITHRA M\Desktop\Programs🗃️\Projects💻\SkillZen-AI"
.\venv\Scripts\python.exe -m pip install -r backend\requirements.txt
Get-Content backend\schema.sql | mysql -u root -p
.\venv\Scripts\python.exe -m backend.app
```

The API runs at `http://127.0.0.1:5000`.

## Main endpoints

| Area | Base path | Operations |
|---|---|---|
| Authentication | `/api/auth` | CSRF, register, login, logout, current user |
| Profile | `/api/profile` | Get and save profile |
| Tasks | `/api/tasks` | List, create, get, update, patch, delete, update status |
| Study planner | `/api/planner` | List, create, get, update, delete |
| Skills | `/api/skills` | List, create, update, delete |
| Internships | `/api/internships` | List, create, update, delete |
| Placement | `/api/placement` | List, create, update, delete |
| Notifications | `/api/notifications` | List, generate reminders, mark read |
| Analytics | `/api/analytics` | Dashboard, progress history, create snapshot |

State-changing requests require an `X-CSRF-Token` header whose value comes from `GET /api/auth/csrf`. Authentication is session-based; CORS credentials must be enabled by the client.
