"""
backend/main.py
FastAPI application entry point.
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from database import init_db
from routes import auth, game, events, content

app = FastAPI(
    title="Life in Motion API",
    description="Vanguard 20-Year Financial Simulation Game for Students",
    version="1.0.0"
)

# Allow React / Vite frontend calls
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def startup():
    init_db()


# Include routers matching team split specifications
app.include_router(auth.router)
app.include_router(game.router)
app.include_router(events.router)
app.include_router(content.router)


@app.get("/")
def health_check():
    return {"status": "ok", "app": "Life in Motion"}