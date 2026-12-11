"""
PostgreSQL setup + ORM models for StepUpFinance / Vanguard 20-Year Game.
"""
from __future__ import annotations

import os
import secrets
import uuid
from datetime import datetime
from decimal import Decimal
from typing import Iterator, Optional, Dict, Any, List

from sqlalchemy import (
    BigInteger, Boolean, CheckConstraint, DateTime, ForeignKey, Index, Integer,
    Numeric, SmallInteger, String, UniqueConstraint, create_engine, func, select, text
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, relationship, sessionmaker

from services.game_engine import net_worth

# --------------------------------------------------------------------------
# Engine + session
# --------------------------------------------------------------------------
DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql+psycopg://ExistentialCrisis:vanguard_secret_pass@localhost:5432/vanguard_game"
)

engine = create_engine(DATABASE_URL, pool_pre_ping=True, pool_size=10, max_overflow=20)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_db() -> Iterator[Session]:
    """FastAPI dependency: one session per request, committed by the route."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    """Create extension and tables if missing (called at startup)."""
    with engine.begin() as conn:
        conn.execute(text("CREATE EXTENSION IF NOT EXISTS pgcrypto"))
    Base.metadata.create_all(engine)


def _uuid_pk() -> Mapped[uuid.UUID]:
    return mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        server_default=text("gen_random_uuid()"),
        default=uuid.uuid4
    )


def _created() -> Mapped[datetime]:
    return mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )


# --------------------------------------------------------------------------
# Models
# --------------------------------------------------------------------------
class Player(Base):
    __tablename__ = "players"

    id: Mapped[uuid.UUID] = _uuid_pk()
    nickname: Mapped[str] = mapped_column(String(40), unique=True, nullable=False)
    language: Mapped[str] = mapped_column(String(5), default="en", server_default="en", nullable=False)
    token: Mapped[str] = mapped_column(
        String(64),
        unique=True,
        nullable=False,
        default=lambda: secrets.token_urlsafe(32)
    )
    knowledge: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    created_at: Mapped[datetime] = _created()
    last_seen_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False
    )

    games: Mapped[list["Game"]] = relationship(back_populates="player", cascade="all, delete-orphan")


class Game(Base):
    __tablename__ = "games"
    __table_args__ = (
        Index("ix_games_player", "player_id"),
        Index("ix_games_finished", "finished", text("net_worth DESC")),
    )

    id: Mapped[uuid.UUID] = _uuid_pk()
    player_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("players.id", ondelete="CASCADE"), nullable=False)
    seed: Mapped[int] = mapped_column(BigInteger, nullable=False)
    profile: Mapped[str] = mapped_column(String(30), nullable=False)
    year: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    phase: Mapped[str] = mapped_column(String(20), default="tutorial", server_default="tutorial", nullable=False)
    net_worth: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=0, server_default="0", nullable=False)
    happiness: Mapped[Decimal] = mapped_column(Numeric(5, 2), default=70, server_default="70", nullable=False)
    finished: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false", nullable=False)
    state: Mapped[dict] = mapped_column(JSONB, nullable=False)
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False
    )

    player: Mapped[Player] = relationship(back_populates="games")
    snapshots: Mapped[list["GameSnapshot"]] = relationship(back_populates="game", cascade="all, delete-orphan")
    events: Mapped[list["GameEvent"]] = relationship(back_populates="game", cascade="all, delete-orphan")


class GameSnapshot(Base):
    __tablename__ = "game_snapshots"
    __table_args__ = (UniqueConstraint("game_id", "year", name="uq_snapshot_year"),)

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    game_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("games.id", ondelete="CASCADE"), nullable=False)
    year: Mapped[int] = mapped_column(Integer, nullable=False)
    state: Mapped[dict] = mapped_column(JSONB, nullable=False)
    created_at: Mapped[datetime] = _created()

    game: Mapped[Game] = relationship(back_populates="snapshots")


class GameEvent(Base):
    __tablename__ = "game_events"
    __table_args__ = (Index("ix_events_game", "game_id"),)

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    game_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("games.id", ondelete="CASCADE"), nullable=False)
    year: Mapped[int] = mapped_column(Integer, nullable=False)
    event_id: Mapped[str] = mapped_column(String(40), nullable=False)
    kind: Mapped[str] = mapped_column(String(20), nullable=False)
    choice: Mapped[Optional[str]] = mapped_column(String(50))
    correct: Mapped[Optional[bool]] = mapped_column(Boolean)
    outcome: Mapped[Optional[dict]] = mapped_column(JSONB)
    created_at: Mapped[datetime] = _created()

    game: Mapped[Game] = relationship(back_populates="events")


class QuizAttempt(Base):
    __tablename__ = "quiz_attempts"
    __table_args__ = (
        CheckConstraint("phase IN ('pre', 'post', 'reel')", name="ck_quiz_phase"),
        Index("ix_quiz_player", "player_id", "phase"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    player_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("players.id", ondelete="CASCADE"), nullable=False)
    quiz_id: Mapped[str] = mapped_column(String(40), nullable=False)
    phase: Mapped[str] = mapped_column(String(10), default="reel", server_default="reel", nullable=False)
    score: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    max_score: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    answers: Mapped[Optional[dict]] = mapped_column(JSONB)
    created_at: Mapped[datetime] = _created()


class ReelProgress(Base):
    __tablename__ = "reel_progress"

    player_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("players.id", ondelete="CASCADE"), primary_key=True)
    reel_id: Mapped[str] = mapped_column(String(40), primary_key=True)
    viewed: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true", nullable=False)
    liked: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false", nullable=False)
    saved: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false", nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False
    )


# --------------------------------------------------------------------------
# State Synchronization Helpers
# --------------------------------------------------------------------------
def get_player_by_token(db: Session, token: str) -> Optional[Player]:
    return db.scalar(select(Player).where(Player.token == token))


def save_game_state(db: Session, game: Game, state: Dict[str, Any], record_snapshot: bool = True) -> None:
    """Sync game_engine state dictionary with the database Game row."""
    current_net_worth = net_worth(state)

    game.state = state
    game.year = state["year"]
    game.phase = state["phase"]
    game.finished = (state["phase"] == "finished")
    game.happiness = Decimal(str(round(state["happiness"], 2)))
    game.net_worth = Decimal(str(round(current_net_worth, 2)))

    # Ensure game has an ID before creating dependent snapshot records
    if game.id is None:
        db.flush()

    if record_snapshot:
        existing_snap = db.scalar(
            select(GameSnapshot).where(
                GameSnapshot.game_id == game.id,
                GameSnapshot.year == state["year"]
            )
        )
        if not existing_snap:
            # Use relationship or explicit ID
            db.add(GameSnapshot(game_id=game.id, year=state["year"], state=state))


def rewind_game_to_year(db: Session, game: Game, to_year: int) -> Dict[str, Any]:
    snap = db.scalar(
        select(GameSnapshot).where(
            GameSnapshot.game_id == game.id,
            GameSnapshot.year == to_year
        )
    )
    if snap is None:
        raise ValueError(f"No snapshot found for year {to_year}")

    for later in db.scalars(
        select(GameSnapshot).where(
            GameSnapshot.game_id == game.id,
            GameSnapshot.year > to_year
        )
    ):
        db.delete(later)

    game.state = snap.state
    game.year = snap.state["year"]
    game.phase = snap.state["phase"]
    game.finished = (snap.state["phase"] == "finished")
    game.happiness = Decimal(str(round(snap.state["happiness"], 2)))
    game.net_worth = Decimal(str(round(net_worth(snap.state), 2)))
    return snap.state


def leaderboard(db: Session, limit: int = 20) -> List[Dict[str, Any]]:
    rows = db.execute(
        select(Player.nickname, Game.net_worth, Game.happiness)
        .join(Game, Game.player_id == Player.id)
        .where(Game.finished.is_(True))
        .order_by(Game.net_worth.desc())
        .limit(limit)
    ).all()
    return [{"nickname": n, "net_worth": float(w), "happiness": float(h)} for n, w, h in rows]