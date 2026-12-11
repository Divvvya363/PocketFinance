"""
backend/routes/game.py
Core gameplay endpoints: simulation loop, purchases, banking, and rewind.
"""

import uuid
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Header
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from database import get_db, Game, get_player_by_token, save_game_state
from services import game_engine as engine

router = APIRouter(prefix="/game", tags=["Game"])


def _get_active_game(db: Session, token: str, game_id: Optional[uuid.UUID] = None) -> Game:
    """Helper to authenticate token and fetch the student's active game."""
    player = get_player_by_token(db, token)
    if not player:
        raise HTTPException(status_code=401, detail="Invalid session token.")
    
    query = select(Game).where(Game.player_id == player.id)
    if game_id:
        query = query.where(Game.id == game_id)
    else:
        query = query.order_by(Game.created_at.desc())

    game = db.scalar(query)
    if not game:
        raise HTTPException(status_code=404, detail="Active game session not found.")
    return game


# --- Request Schemas ---
class TutorialAnswerReq(BaseModel):
    player_answer: float


class BuyItemReq(BaseModel):
    item_id: str


class DepositReq(BaseModel):
    product_id: str
    amount: float
    term_years: Optional[int] = None


class WithdrawReq(BaseModel):
    holding_id: int
    amount: Optional[float] = None


class ReelWatchReq(BaseModel):
    reel_id: str


class AutoSaveReq(BaseModel):
    monthly_amount: float


# --- Routes ---
@router.get("/state")
def get_state(x_token: str = Header(...), db: Session = Depends(get_db)):
    """GET /game/state: Returns public game state for frontend meters & hub."""
    game = _get_active_game(db, x_token)
    return engine.public_state(game.state)


@router.post("/tutorial/finish")
def finish_tutorial(x_token: str = Header(...), db: Session = Depends(get_db)):
    """Completes tutorial, advances to year 1 in 'year' phase, and saves state."""
    game = _get_active_game(db, x_token)
    
    try:
        res = engine.finish_month_one(game.state)
        # Guarantee phase transition out of tutorial
        game.state["phase"] = "year"
        if game.state.get("year", 0) == 0:
            game.state["year"] = 1

        flag_modified(game, "state")
        save_game_state(db, game, game.state, record_snapshot=True)
        db.commit()

        return {
            "status": "tutorial_completed",
            "phase": game.state["phase"],
            "year": game.state["year"],
            "result": res
        }
    except engine.GameError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/next-year")
def next_year(x_token: str = Header(...), db: Session = Depends(get_db)):
    """POST /game/next-year: Runs simulate_year(), returns the year-end report."""
    game = _get_active_game(db, x_token)
    
    # Block jumping to next year if a surprise card is waiting for a choice
    if game.state.get("pending_event"):
        raise HTTPException(status_code=400, detail="Please resolve the pending event via /events/choose first.")

    try:
        # 1. Simulate the 12 months (incomes, bills, shortfalls).
        #    From the 'year' phase (after Month 1 or /game/start-year) the year is already open.
        if game.state.get("phase") == "year":
            begin_report = engine.simulate_year(game.state)
        else:
            begin_report = engine.begin_year(game.state)

        # 2. Draw & handle year event automatically if not already run
        # 2. Every year has an emergency: if the player hasn't had one, a forced bill is paid now.
        events = engine.load_content("events")
        drawn_event = engine.draw_event(game.state, events, kind="emergency")
        if drawn_event and drawn_event.get("type") == "emergency":
            engine.resolve_emergency(game.state, drawn_event)

        # 3. Finalize returns, debt amortizations, and Year-End report
        year_report = engine.end_year(game.state)

        flag_modified(game, "state")
        save_game_state(db, game, game.state, record_snapshot=True)
        db.commit()

        return {
            "begin_summary": begin_report,
            "year_end_report": year_report,
            "state": engine.public_state(game.state)
        }
    except engine.GameError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/start-year")
def start_year(x_token: str = Header(...), db: Session = Depends(get_db)):
    """From the year-end report, open the next year for decisions (phase 'year')."""
    game = _get_active_game(db, x_token)
    try:
        state = engine.open_year(game.state)
        flag_modified(game, "state")
        save_game_state(db, game, game.state, record_snapshot=False)
        db.commit()
        return {"state": state}
    except engine.GameError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/auto-save")
def auto_save(req: AutoSaveReq, x_token: str = Header(...), db: Session = Depends(get_db)):
    """Planner: monthly 'pay yourself first' amount."""
    game = _get_active_game(db, x_token)
    try:
        res = engine.set_auto_save(game.state, req.monthly_amount)
        flag_modified(game, "state")
        save_game_state(db, game, game.state, record_snapshot=False)
        db.commit()
        return res
    except engine.GameError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/insurance")
def insurance(x_token: str = Header(...), db: Session = Depends(get_db)):
    """Bank: health insurance for this year."""
    game = _get_active_game(db, x_token)
    try:
        res = engine.buy_insurance(game.state)
        flag_modified(game, "state")
        save_game_state(db, game, game.state, record_snapshot=False)
        db.commit()
        return res
    except engine.GameError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/deposit")
def make_deposit(req: DepositReq, x_token: str = Header(...), db: Session = Depends(get_db)):
    """POST /game/deposit: Bank tab - moves surplus cash into unlocked product."""
    game = _get_active_game(db, x_token)
    try:
        res = engine.deposit(game.state, req.product_id, req.amount, req.term_years)
        flag_modified(game, "state")
        save_game_state(db, game, game.state)
        db.commit()
        return res
    except engine.GameError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/withdraw")
def make_withdrawal(req: WithdrawReq, x_token: str = Header(...), db: Session = Depends(get_db)):
    """Bank tab: Withdraw funds or break FD early."""
    game = _get_active_game(db, x_token)
    try:
        res = engine.withdraw(game.state, req.holding_id, req.amount)
        flag_modified(game, "state")
        save_game_state(db, game, game.state)
        db.commit()
        return res
    except engine.GameError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/rewind")
def rewind_decision(x_token: str = Header(...), db: Session = Depends(get_db)):
    """POST /game/rewind: Restores snapshot before the last decision."""
    game = _get_active_game(db, x_token)
    try:
        restored = engine.rewind(game.state)
        flag_modified(game, "state")
        save_game_state(db, game, game.state, record_snapshot=False)
        db.commit()
        return {"message": "State rewound successfully", "state": restored}
    except engine.GameError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/store/buy")
def buy_item(req: BuyItemReq, x_token: str = Header(...), db: Session = Depends(get_db)):
    """Store tab: purchase needs and wants."""
    game = _get_active_game(db, x_token)
    try:
        res = engine.buy(game.state, req.item_id)
        flag_modified(game, "state")
        save_game_state(db, game, game.state)
        db.commit()
        return res
    except engine.GameError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/reel/watch")
def watch_reel(req: ReelWatchReq, x_token: str = Header(...), db: Session = Depends(get_db)):
    """Records a completed educational reel and applies any early product unlock."""
    game = _get_active_game(db, x_token)
    reel = next((item for item in engine.load_content("reels") if item.get("id") == req.reel_id), None)
    if not reel:
        raise HTTPException(status_code=404, detail="Reel not found.")
    unlocks = reel.get("unlocks", [])
    if not isinstance(unlocks, list):
        raise HTTPException(status_code=500, detail="Reel unlock metadata is invalid.")

    for concept in unlocks:
        engine.mark_reel_watched(game.state, concept)
    flag_modified(game, "state")
    save_game_state(db, game, game.state, record_snapshot=False)
    db.commit()
    return {"reel_id": req.reel_id, "unlocked": game.state.get("unlocked", []), "state": engine.public_state(game.state)}


@router.post("/jump")
def debug_jump(year: int, x_token: str = Header(...), db: Session = Depends(get_db)):
    """Debug route for demo: jumps state to requested year."""
    game = _get_active_game(db, x_token)
    try:
        state = engine.autoplay(game.state, target_year=year)
        flag_modified(game, "state")
        save_game_state(db, game, game.state, record_snapshot=True)
        db.commit()
        return {"state": state}
    except engine.GameError as e:
        raise HTTPException(status_code=400, detail=str(e))