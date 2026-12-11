"""
backend/routes/auth.py
Player registration and session lookup via tokens (minor-safe, nickname-only).
"""

from typing import Literal

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from database import get_db, Player, Game, save_game_state
from services.game_engine import new_state, public_state, DEFAULT_PROFILE

router = APIRouter(prefix="/auth", tags=["Auth"])


class JoinRequest(BaseModel):
    nickname: str = Field(..., min_length=2, max_length=40)
    language: str = Field(default="en")
    persona: Literal["volatile_low", "volatile_high", "steady_low", "steady_comfortable",
                     "daily_wage", "gig", "small_business", "salaried"] = Field(default=DEFAULT_PROFILE)


@router.post("/join", status_code=status.HTTP_201_CREATED)
def join_game(req: JoinRequest, db: Session = Depends(get_db)):
    """
    Onboards a student: creates/finds player, initializes a new game in Month 1 tutorial,
    and returns token + initial state.
    """
    clean_nick = req.nickname.strip()
    
    # 1. Fetch or create player
    player = db.scalar(select(Player).where(Player.nickname == clean_nick))
    if not player:
        player = Player(nickname=clean_nick, language=req.language)
        db.add(player)
        db.flush()

    # 2. Start with the player's selected work and its matching income pattern.
    state = new_state(nickname=clean_nick, income_type=req.persona)

    # 3. Create persistent Game record
    game = Game(
        player_id=player.id,
        seed=state["seed"],
        profile=req.persona,
        year=state["year"],
        phase=state["phase"],
        state=state
    )
    db.add(game)
    db.flush()  # Ensures game.id is assigned before snapshot creation

    save_game_state(db, game, state, record_snapshot=True)
    db.commit()

    return {
        "player_id": str(player.id),
        "game_id": str(game.id),
        "token": player.token,
        "state": public_state(state)
    }