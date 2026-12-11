"""
backend/routes/events.py
Handles surprise cards, emergencies, and Scam or Not verification.
"""

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Header
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from database import get_db, save_game_state
from routes.game import _get_active_game
from services import game_engine as engine

# Define router instance that main.py imports
router = APIRouter(tags=["Events & Scams"])


class ChoiceReq(BaseModel):
    choice_index: int


class ScamAnswerReq(BaseModel):
    scam_id: str
    says_scam: bool


@router.get("/events/next")
def get_next_event(kind: Optional[str] = None, x_token: str = Header(...), db: Session = Depends(get_db)):
    """Fetches the pending event or draws a new one for the active year."""
    game = _get_active_game(db, x_token)

    # Return already active event if player hasn't made a choice yet
    if game.state.get("pending_event"):
        return {"event": game.state["pending_event"]}

    events = engine.load_content("events")
    if not events:
        raise HTTPException(status_code=404, detail="No events found in backend/content/events.json")

    try:
        # kind: "regular" (family/household/opportunity) or "emergency"; omitted = any one card per year
        event = engine.draw_event(game.state, events, kind=kind)
        # Store as pending until resolved via /events/choose
        game.state["pending_event"] = event
        flag_modified(game, "state")
        save_game_state(db, game, game.state, record_snapshot=False)
        db.commit()
        return {"event": event}
    except engine.GameError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/events/choose")
def apply_event_choice(req: ChoiceReq, x_token: str = Header(...), db: Session = Depends(get_db)):
    """Applies player choice on the active surprise event card."""
    game = _get_active_game(db, x_token)

    event = game.state.get("pending_event")
    if not event:
        raise HTTPException(status_code=400, detail="No active surprise card pending a choice. Call /events/next first.")

    if event.get("type") == "emergency":
        raise HTTPException(status_code=400, detail="Emergency events do not take choices.")

    try:
        result = engine.apply_choice(game.state, event, req.choice_index)
        # Clear unresolved event once choice is made
        game.state["pending_event"] = None
        flag_modified(game, "state")
        save_game_state(db, game, game.state, record_snapshot=False)
        db.commit()
        return result
    except engine.GameError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/events/emergency")
def pay_emergency(x_token: str = Header(...), db: Session = Depends(get_db)):
    """Pays the pending emergency card (forced cost: savings, then wallet, then a loan)."""
    game = _get_active_game(db, x_token)
    event = game.state.get("pending_event")
    if not event or event.get("type") != "emergency":
        raise HTTPException(status_code=400, detail="No emergency is waiting to be paid.")
    try:
        result = engine.resolve_emergency(game.state, event)
        game.state["pending_event"] = None
        flag_modified(game, "state")
        save_game_state(db, game, game.state, record_snapshot=False)
        db.commit()
        return result
    except engine.GameError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/scams/next")
def get_next_scam():
    """Fetches the next scam card to evaluate."""
    scams = engine.load_content("scams")
    return scams[0] if scams else {}


@router.post("/scams/answer")
def check_scam(req: ScamAnswerReq, x_token: str = Header(...), db: Session = Depends(get_db)):
    """Verifies Scam or Not (Pause / Verify / Consult)."""
    game = _get_active_game(db, x_token)
    scams = engine.load_content("scams")
    scam = next((s for s in scams if s["id"] == req.scam_id), None)
    if not scam:
        raise HTTPException(status_code=404, detail="Scam not found")

    result = engine.answer_scam(game.state, scam, req.says_scam)
    flag_modified(game, "state")
    save_game_state(db, game, game.state, record_snapshot=False)
    db.commit()
    return result