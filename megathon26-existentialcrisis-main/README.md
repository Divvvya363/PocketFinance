# Setup and Run

## Prerequisites

- Python 3.10 or newer
- Node.js and npm
- PostgreSQL, with permission for the application to create the `pgcrypto` extension
- A PostgreSQL database for the application

No externally hosted datasets or model weights are required.

## 1. Configure PostgreSQL

Create a database, for example:

```sql
CREATE DATABASE vanguard_game;
```

The backend creates its tables and enables `pgcrypto` when it starts. The PostgreSQL
user in the connection URL must have access to the database and permission to enable
that extension (or have it enabled by an administrator beforehand).

## 2. Start the backend

In PowerShell, from the repository root:

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
$env:DATABASE_URL = "postgresql+psycopg://<USER>:<PASSWORD>@localhost:5432/vanguard_game"
python -m uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

Replace `<USER>` and `<PASSWORD>` with your PostgreSQL credentials. If either contains
characters that are not valid in a URL, URL-encode them. Keep the backend running.

## 3. Start the frontend

Open a second PowerShell window at the repository root:

```powershell
cd frontend
npm ci
npm run dev
```

Open the local URL printed by Vite (normally `http://localhost:5173`). The Vite
development server forwards `/api` requests to the backend on port `8000`.

## Optional: build the frontend

From the repository root:

```powershell
cd frontend
npm ci
npm run build
```

The production build is written to `frontend/dist/`.