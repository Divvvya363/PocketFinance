"""
backend/routes/content.py
Serves educational reels, quizzes, and localization strings.
"""

import json
from pathlib import Path
from fastapi import APIRouter, HTTPException

# Define router instance exported to main.py
router = APIRouter(prefix="/content", tags=["Content"])

CONTENT_DIR = Path(__file__).resolve().parent.parent / "content"


def _load_json_file(filename: str):
    file_path = CONTENT_DIR / filename
    if not file_path.exists():
        return []
    with open(file_path, "r", encoding="utf-8") as f:
        try:
            return json.load(f)
        except json.JSONDecodeError:
            return []


@router.get("/reels")
def get_reels():
    """Returns educational reels formatted as Hook, Concept, Example, Takeaway."""
    return _load_json_file("reels.json")


@router.get("/quizzes")
def get_quizzes():
    """Returns quiz questions for mini-checks and learning evaluation."""
    return _load_json_file("quizzes.json")


@router.get("/i18n/{lang}")
def get_translation(lang: str):
    """Returns localized strings for en, hi, or te."""
    file_path = CONTENT_DIR / "i18n" / f"{lang}.json"
    if not file_path.exists():
        raise HTTPException(status_code=404, detail=f"Language '{lang}' not found.")
    with open(file_path, "r", encoding="utf-8") as f:
        try:
            return json.load(f)
        except json.JSONDecodeError:
            raise HTTPException(status_code=500, detail="Invalid language JSON format.")