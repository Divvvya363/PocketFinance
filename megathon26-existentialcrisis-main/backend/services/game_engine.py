"""
backend/services/game_engine.py
Game engine for Life in Motion (Vanguard 20-Year Game).

The engine is plain Python: it takes a `state` dict, changes it, and returns
a result dict. No database or web code lives here, so routes stay thin:
    route loads state from DB -> calls one function here -> saves state -> returns result.

Year flow (matches the design doc):
    finish_month_one()           Month 1 tutorial: bills, store, "calculate your savings"
    begin_year()                 Runs 12 months: uneven income, auto-save, bills, essentials, gaps
    buy() / deposit() /          Store, Bank, insurance during the year
    withdraw() / buy_insurance()
    draw_event() +               Surprise card (choices) or emergency (forced cost)
      apply_choice() / resolve_emergency()
    end_year()                   Interest, maturities, loan EMIs, report, lesson, next reel
    rewind()                     Restore the snapshot taken before the last decision

Income is IRREGULAR by default (daily wage, gig, small business). Each of the 12 months in a
year pays a different amount, and thin months can force borrowing. The engine tells the UI
the "safe budget" (average of the lowest months) so students learn to plan on the lower figure.

Everything is deterministic: the random draws come from (seed, year), so after a
rewind the same event comes back and only the player's decision changes.

All money is in rupees. Prices (bills, event costs) grow with inflation via
state["price_index"]. Numbers here are rough on purpose: tune them tomorrow.

Educational only. Simulations are assumptions, not promises.
"""

from __future__ import annotations

import copy
import json
import random
from pathlib import Path
from typing import Any, Dict, List, Optional

from services.formulas import (
    calculate_compound_interest,
    calculate_emi,
    calculate_inflation_adjusted_value,
    calculate_net_worth,
)

# --------------------------------------------------------------------------
# Tuning knobs (change these, not the logic)
# --------------------------------------------------------------------------
CONTENT_DIR = Path(__file__).resolve().parent.parent / "content"

MAX_YEAR = 20
START_INCOME = 15_000          # average household income per month (it varies month to month)
FIXED_BILLS = 5_000            # per month: rent, electricity, phone
ESSENTIALS = 6_000             # per month: groceries, transport (auto-charged every month)
INFLATION_PCT = 5.0
START_HAPPINESS = 70
HAPPINESS_DRIFT = -10          # per year: you must spend a little on yourself
BURNOUT_BELOW = 30
HIGH_HAPPINESS = 85
HEALTH_PREMIUM = 2_500         # per year
LOAN_RATE_PCT = 24.0           # informal / instant-loan rate when you run short; +4 if credit score is low
NET_WORTH_TARGET = 1_500_000   # net worth that scores 100 in final_score
MAX_SNAPSHOTS = 5

# Stages from the design doc. Month 1 is the tutorial (year 0).
STAGES = [
    {"id": 0, "name": "Budget basics", "years": [0, 0]},
    {"id": 1, "name": "Safety first", "years": [1, 3]},
    {"id": 2, "name": "Long-term and tax", "years": [4, 7]},
    {"id": 3, "name": "Market investing", "years": [8, 12]},
    {"id": 4, "name": "Wealth building", "years": [13, 20]},
]

# How the household earns. Chosen on the join screen.
# base_income = average monthly income in Year 1; volatility = how much a month can swing around it;
# a "dry spell" is a few months of very little income (no orders, no shifts, a job gap).
# Tuned so the four choices end Year 20 within roughly +/-20% of each other with the same play:
# steady incomes are predictable, volatile ones bring thin months and the risk of borrowing.
PROFILES = {
    "volatile_low": {"label": "Volatile, lower income", "base_income": 14_200, "volatility": 0.32, "growth_pct": 5,
                     "dry_spell_chance": 0.15, "dry_spell_factor": [0.35, 0.6], "dry_spell_from": 2},
    "volatile_high": {"label": "Volatile, higher income", "base_income": 15_400, "volatility": 0.32, "growth_pct": 5,
                      "dry_spell_chance": 0.15, "dry_spell_factor": [0.35, 0.6], "dry_spell_from": 2},
    "steady_low": {"label": "Steady, lower income", "base_income": 14_200, "volatility": 0.06, "growth_pct": 5,
                   "dry_spell_chance": 0.05, "dry_spell_factor": [0.5, 0.7], "dry_spell_from": 4},
    "steady_comfortable": {"label": "Steady, comfortable income", "base_income": 15_000, "volatility": 0.06, "growth_pct": 5,
                           "dry_spell_chance": 0.05, "dry_spell_factor": [0.5, 0.7], "dry_spell_from": 4},
    # Older job-based profiles, kept so saved games and older clients still load.
    "daily_wage": {"label": "Daily wage work", "volatility": 0.35, "growth_pct": 4,
                   "dry_spell_chance": 0.20, "dry_spell_factor": [0.25, 0.5], "dry_spell_from": 2},
    "gig": {"label": "Gig / part-time work", "volatility": 0.30, "growth_pct": 5,
            "dry_spell_chance": 0.15, "dry_spell_factor": [0.25, 0.5], "dry_spell_from": 2},
    "small_business": {"label": "Small business (auto, tailoring, shop)", "volatility": 0.25, "growth_pct": 6,
                       "dry_spell_chance": 0.12, "dry_spell_factor": [0.3, 0.55], "dry_spell_from": 2},
    "salaried": {"label": "Fixed salary (later in life)", "volatility": 0.0, "growth_pct": 8,
                 "dry_spell_chance": 0.06, "dry_spell_factor": [0.0, 0.0], "dry_spell_from": 4},  # job loss
}
INCOME_CHOICES = ["volatile_low", "volatile_high", "steady_low", "steady_comfortable"]
DEFAULT_PROFILE = "gig"

# Products. kind: savings (withdraw anytime) | fixed (locked term) | market (varies).
# To add a product (RD, EPF, NPS, gold, ETF...), add one entry here. No other code changes.
PRODUCTS = {
    "savings_account": {
        "name": "Savings account", "kind": "savings", "unlock_year": 0, "rate": 3.0,
        "risk": "None", "lock": "None",
        "teaches": "Safe place for cash; loses value to inflation",
    },
    "fd": {
        "name": "Fixed deposit (FD)", "kind": "fixed", "unlock_year": 1, "rate": 7.0,
        "min_term": 1, "max_term": 5, "break_penalty_pct": 1.0,
        "risk": "Very low", "lock": "Chosen term; penalty if broken early",
        "teaches": "Fixed interest vs access to money",
    },
    "rd": {
        "name": "Recurring deposit (RD)", "kind": "fixed", "unlock_year": 1, "rate": 6.5,
        "min_term": 1, "max_term": 5, "break_penalty_pct": 1.0,
        "risk": "Very low", "lock": "Chosen term; penalty if broken early",
        "teaches": "Build a deposit with regular contributions",
    },
    "ppf": {
        "name": "Public provident fund (PPF)", "kind": "fixed", "unlock_year": 4, "rate": 7.1,
        "min_term": 15, "max_term": 15, "break_penalty_pct": None,   # None = cannot be broken
        "risk": "Very low", "lock": "15 years",
        "teaches": "Long-term tax-free compounding",
    },
    "index_fund": {
        "name": "Index fund", "kind": "market", "unlock_year": 8, "rate": 11.0, "volatility": 14.0,
        "risk": "Medium", "lock": "None",
        "teaches": "Low-cost investing that tracks the market",
    },
    "mutual_fund": {
        "name": "Mutual fund", "kind": "market", "unlock_year": 8, "rate": 10.0, "volatility": 12.0,
        "risk": "Low to high by fund type", "lock": "None",
        "teaches": "Pooled, professionally managed investing",
    },
    "direct_stocks": {
        "name": "Direct stocks", "kind": "market", "unlock_year": 13, "rate": 12.0, "volatility": 25.0,
        "risk": "High", "lock": "None",
        "teaches": "Company research, concentration risk",
    },
}

# Default store. Prices are in year-1 rupees and grow with inflation.
# "tutorial_only" items appear only in Month 1 (in later years essentials are auto-charged).
STORE_ITEMS = [
    {"id": "groceries", "name": "Month's groceries", "category": "need", "cost": 4_500, "happiness": 0, "tutorial_only": True},
    {"id": "transport", "name": "Bus pass", "category": "need", "cost": 1_500, "happiness": 0, "tutorial_only": True},
    {"id": "books", "name": "Study books", "category": "need", "cost": 800, "happiness": 2},
    {"id": "outing", "name": "Outing with friends", "category": "want", "cost": 300, "happiness": 8},
    {"id": "clothes", "name": "New clothes", "category": "want", "cost": 1_200, "happiness": 10},
    {"id": "hobby", "name": "Hobby class", "category": "want", "cost": 500, "happiness": 7},
    {"id": "phone_upgrade", "name": "Phone upgrade", "category": "want", "cost": 8_000, "happiness": 15},
]

# Lesson shown on the year-end report, with the reel it suggests.
LESSONS = {
    "emergency_fund": ("An emergency fund keeps you from borrowing when trouble hits.", "emergency_fund"),
    "insurance": ("Insurance pays most of a big bill, so your savings stay safe.", "insurance"),
    "credit_score": ("Missed EMIs lower your credit score and make future loans costlier.", "credit_score"),
    "needs_vs_wants": ("Wants raise happiness, but too many drain your savings. Plan them.", "needs_vs_wants"),
    "irregular_income": ("Budget on your thin months, not your best month.", "irregular_income"),
    "liquidity": ("Money locked in an FD can't help in a thin month. Keep some cash you can reach.", "liquidity"),
    "inflation": ("Cash that sits idle loses buying power every year.", "inflation"),
    "compound_interest": ("Start early. Time does the work on your money.", "compound_interest"),
}

YEARLY_FLAGS = {"health_insurance", "crash_this_year", "dry_spell_this_year"}   # cleared at the start of each year


class GameError(Exception):
    """Invalid move. Routes should turn this into an HTTP 400 with the message."""


# --------------------------------------------------------------------------
# Small helpers
# --------------------------------------------------------------------------
def _round(x: float) -> float:
    return round(float(x), 2)


def _clamp(x: float, low: float = 0, high: float = 100) -> float:
    return max(low, min(high, x))


def _empty_log() -> Dict[str, float]:
    return {"income": 0.0, "bills": 0.0, "essentials": 0.0, "needs": 0.0, "wants": 0.0,
            "events": 0.0, "premiums": 0.0, "loan_payments": 0.0, "returns": 0.0}


def load_content(name: str) -> List[Dict[str, Any]]:
    """Load backend/content/<name>.json (events, scams, reels...). Empty list if missing."""
    path = CONTENT_DIR / f"{name}.json"
    if not path.exists():
        return []
    with open(path, encoding="utf-8") as f:
        try:
            content = f.read().strip()
            if not content:
                return []
            return json.loads(content)
        except json.JSONDecodeError:
            return []


def get_stage(year: int) -> Dict[str, Any]:
    for stage in STAGES:
        if stage["years"][0] <= year <= stage["years"][1]:
            return stage
    return STAGES[-1]


def _require_phase(state: Dict[str, Any], *phases: str) -> None:
    if state["phase"] not in phases:
        raise GameError(f"Not allowed right now (game is in '{state['phase']}' phase).")


# --------------------------------------------------------------------------
# Holdings: savings, FDs, funds
# --------------------------------------------------------------------------
def _savings_balance(state: Dict[str, Any]) -> float:
    return _round(sum(h["amount"] for h in state["holdings"] if h["product"] == "savings_account"))


def _liquid(state: Dict[str, Any]) -> float:
    return _round(state["wallet"] + _savings_balance(state))


def _new_holding(state: Dict[str, Any], product: str, amount: float, term: Optional[int] = None) -> Dict[str, Any]:
    state["next_id"] += 1
    holding = {"id": state["next_id"], "product": product, "principal": _round(amount),
               "amount": _round(amount), "start_year": state["year"], "term_years": term}
    state["holdings"].append(holding)
    return holding


def _add_to_savings(state: Dict[str, Any], amount: float) -> None:
    for h in state["holdings"]:
        if h["product"] == "savings_account":
            h["amount"] = _round(h["amount"] + amount)
            h["principal"] = _round(h["principal"] + amount)
            return
    _new_holding(state, "savings_account", amount)


def _take_from_savings(state: Dict[str, Any], amount: float) -> float:
    taken = 0.0
    for h in state["holdings"]:
        if h["product"] != "savings_account":
            continue
        t = min(h["amount"], amount - taken)
        h["amount"] = _round(h["amount"] - t)
        h["principal"] = _round(max(0.0, h["principal"] - t))
        taken += t
    return _round(taken)


def net_worth(state: Dict[str, Any]) -> float:
    assets: Dict[str, float] = {}
    for h in state["holdings"]:
        assets[h["product"]] = assets.get(h["product"], 0.0) + h["amount"]
    debts = {f"loan_{i}": loan["balance"] for i, loan in enumerate(state["loans"])}
    return calculate_net_worth(state["wallet"], assets, debts)


# --------------------------------------------------------------------------
# Money movement: every payment goes through here
# --------------------------------------------------------------------------
def borrow(state: Dict[str, Any], amount: float, years: int = 2, disburse: bool = True,
           source: str = "emergency") -> Dict[str, Any]:
    """
    Take a loan (informal / instant-loan rate). Low credit score means a higher rate.
    Several gaps in the same year with the same source merge into ONE loan.
    """
    for loan in state["loans"]:
        if loan.get("source") == source and loan.get("year_taken") == state["year"]:
            loan["balance"] = _round(loan["balance"] + amount)
            loan["emi"] = calculate_emi(loan["balance"], loan["rate"], loan["years_left"] * 12)
            if disburse:
                state["wallet"] = _round(state["wallet"] + amount)
            return loan
    rate = LOAN_RATE_PCT + (4.0 if state["credit_score"] < 650 else 0.0)
    emi = calculate_emi(amount, rate, years * 12)
    loan = {"source": source, "year_taken": state["year"], "balance": _round(amount),
            "rate": rate, "emi": emi, "years_left": years}
    state["loans"].append(loan)
    if disburse:
        state["wallet"] = _round(state["wallet"] + amount)
    if "has_loan" not in state["flags"]:
        state["flags"].append("has_loan")
    return loan


def _pay(state: Dict[str, Any], amount: float, category: str, savings_first: bool = False,
         allow_borrow: bool = True, stress: bool = True, source: str = "emergency") -> Dict[str, float]:
    """Pay from wallet and savings; borrow the rest (emergencies). Logs under `category`."""
    remaining = _round(amount)
    result = {"wallet": 0.0, "savings": 0.0, "borrowed": 0.0}
    for source in (["savings", "wallet"] if savings_first else ["wallet", "savings"]):
        if remaining <= 0:
            break
        if source == "wallet":
            take = min(state["wallet"], remaining)
            state["wallet"] = _round(state["wallet"] - take)
        else:
            take = _take_from_savings(state, remaining)
        result[source] = _round(take)
        remaining = _round(remaining - take)
    if remaining > 0:
        if not allow_borrow:
            raise GameError("Not enough money.")
        borrow(state, remaining, disburse=False, source=source)
        result["borrowed"] = remaining
        if stress:
            state["happiness"] = _clamp(state["happiness"] - 5)   # debt stress
        remaining = 0.0
    state["log"][category] = _round(state["log"].get(category, 0.0) + amount)
    return result


# --------------------------------------------------------------------------
# State, snapshots, rewind
# --------------------------------------------------------------------------
def new_state(nickname: str = "", seed: Optional[int] = None, income_type: str = DEFAULT_PROFILE) -> Dict[str, Any]:
    """Create a new game at Month 1 (tutorial). Bills arrive in the mailbox right away."""
    if income_type not in PROFILES:
        raise GameError("Unknown income type.")
    start_income = PROFILES[income_type].get("base_income", START_INCOME)
    state: Dict[str, Any] = {
        "nickname": nickname,
        "seed": seed if seed is not None else random.randint(1, 999_999),
        "year": 0,
        "phase": "tutorial",             # tutorial -> ready -> year -> report -> ... -> finished
        "wallet": float(start_income),
        "income_type": income_type,
        "base_income": float(start_income),   # average per month; each month varies around it
        "income_history": [float(start_income)],
        "auto_save": 0.0,                     # "pay yourself first": saved from income each month
        "year_gap_borrowed": 0.0,
        "happiness": START_HAPPINESS,
        "credit_score": 700,
        "price_index": 1.0,
        "holdings": [], "loans": [],
        "unlocked": [], "flags": [], "seen_events": [],
        "next_id": 0,
        "log": _empty_log(),
        "year_events": [],
        "scam_stats": {"seen": 0, "correct": 0, "streak": 0},
        "history": [],
        "snapshots": [],
        "rewinds": 0,
    }
    _pay(state, FIXED_BILLS, "bills", allow_borrow=False)
    refresh_unlocks(state)
    return state


def public_state(state: Dict[str, Any]) -> Dict[str, Any]:
    """What the frontend sees: no seed, no snapshots, plus computed fields."""
    view = {k: v for k, v in state.items() if k not in ("snapshots", "seed")}
    view["net_worth"] = net_worth(state)
    view["savings_balance"] = _savings_balance(state)
    view["stage"] = get_stage(state["year"])
    view["can_rewind"] = bool(state["snapshots"])
    return view


def _snapshot(state: Dict[str, Any]) -> None:
    snap = {k: copy.deepcopy(v) for k, v in state.items() if k != "snapshots"}
    state["snapshots"].append(snap)
    del state["snapshots"][:-MAX_SNAPSHOTS]


def rewind(state: Dict[str, Any]) -> Dict[str, Any]:
    """Go back to just before the last decision (year start, event, or emergency)."""
    if not state["snapshots"]:
        raise GameError("Nothing to rewind to.")
    snap = state["snapshots"].pop()
    remaining = state["snapshots"]
    rewinds = state.get("rewinds", 0) + 1
    state.clear()
    state.update(snap)
    state["snapshots"] = remaining
    state["rewinds"] = rewinds
    return public_state(state)


# --------------------------------------------------------------------------
# Unlocks (stages, early unlock by watching a reel)
# --------------------------------------------------------------------------
def product_unlock_year(state: Dict[str, Any], product_id: str) -> int:
    year = PRODUCTS[product_id]["unlock_year"]
    if f"reel:{product_id}" in state["flags"]:     # watching the matching reel unlocks it 1 year early
        year -= 1
    return max(year, 0)


def refresh_unlocks(state: Dict[str, Any]) -> None:
    state["unlocked"] = [pid for pid in PRODUCTS if state["year"] >= product_unlock_year(state, pid)]


def mark_reel_watched(state: Dict[str, Any], concept: str) -> Dict[str, Any]:
    """Call when the student finishes a reel. If the concept is a product id, it unlocks a year early."""
    flag = f"reel:{concept}"
    if flag not in state["flags"]:
        state["flags"].append(flag)
    refresh_unlocks(state)
    return {"unlocked": state["unlocked"]}


def available_products(state: Dict[str, Any]) -> List[Dict[str, Any]]:
    """For the Bank tab: every product, whether it's unlocked, and when."""
    out = []
    for pid, p in PRODUCTS.items():
        out.append({"id": pid, "name": p["name"], "kind": p["kind"], "rate": p["rate"],
                    "risk": p["risk"], "lock": p["lock"], "teaches": p["teaches"],
                    "unlocked": pid in state["unlocked"],
                    "unlocks_in_year": product_unlock_year(state, pid)})
    return out


# --------------------------------------------------------------------------
# Month 1 tutorial
# --------------------------------------------------------------------------
def store_catalogue(state: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Store items with today's price and the happiness effect, so the UI can show '+8 happiness, -Rs 1,500'."""
    tutorial = state["phase"] == "tutorial"
    items = []
    for item in STORE_ITEMS:
        if item.get("tutorial_only") and not tutorial:
            continue
        items.append({**item, "cost": _round(item["cost"] * state["price_index"])})
    return items


def buy(state: Dict[str, Any], item_id: str) -> Dict[str, Any]:
    """Buy a store item. Needs and wants are logged separately for the pie chart."""
    _require_phase(state, "tutorial", "year")
    item = next((i for i in store_catalogue(state) if i["id"] == item_id), None)
    if item is None:
        raise GameError("That item is not in the store.")
    if state["wallet"] < item["cost"]:
        raise GameError("Not enough cash in your wallet.")
    state["wallet"] = _round(state["wallet"] - item["cost"])
    category = "needs" if item["category"] == "need" else "wants"
    state["log"][category] = _round(state["log"][category] + item["cost"])
    state["happiness"] = _clamp(state["happiness"] + item["happiness"])
    return {"item": item["name"], "cost": item["cost"], "happiness_change": item["happiness"],
            "wallet": state["wallet"], "happiness": state["happiness"]}

def finish_month_one(state: Dict[str, Any]) -> Dict[str, Any]:
    """
    End of the Month 1 tutorial: show where the money went.
    Transitions phase to 'year' and advances to Year 1 so event cards can be drawn.
    Whatever is left in the wallet becomes the starting money for Year 1.
    """
    _require_phase(state, "tutorial")
    log = state["log"]
    income = state["base_income"]
    expenses = _round(log["bills"] + log["needs"] + log["wants"])
    savings = _round(income - expenses)

    # Transition state to active Year 1 gameplay
    state["phase"] = "year"
    state["year"] = 1
    state["tutorial_report"] = {
        "income": income,
        "expenses": expenses,
        "savings": savings,
    }
    state["tutorial_log"] = {"bills": log["bills"], "needs": log["needs"], "wants": log["wants"]}
    refresh_unlocks(state)

    return {
        "income": income,
        "expenses": expenses,
        "savings": savings,
        "pie": {
            "bills": log["bills"],
            "needs": log["needs"],
            "wants": log["wants"],
        },
        "message": f"Income ₹{income:,.0f} - Expenses ₹{expenses:,.0f} = Savings ₹{savings:,.0f}.",
    }

# --------------------------------------------------------------------------
# The yearly loop
# --------------------------------------------------------------------------
def set_auto_save(state: Dict[str, Any], monthly_amount: float) -> Dict[str, Any]:
    """'Pay yourself first': this much goes to savings every month, if the month's bills are covered."""
    if state["phase"] == "finished":
        raise GameError("The game is finished.")
    amount = _round(monthly_amount)
    if amount < 0:
        raise GameError("Enter zero or more.")
    state["auto_save"] = amount
    return {"auto_save": amount}


def income_summary(state: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """For the Planner: the safe figure to budget on is the average of the LOWEST months."""
    h = state["income_history"]
    if not h:
        return None
    average = sum(h) / len(h)
    lowest = sorted(h)[:3]
    return {"average": _round(average), "lowest": _round(min(h)), "highest": _round(max(h)),
            "suggested_budget": _round(sum(lowest) / len(lowest)),
            "thin_months": sum(1 for x in h if x < 0.8 * average)}


def _month_factors(rng: random.Random, profile: Dict[str, Any], year: int):
    """Returns (12 multipliers on base income, whether a dry spell hit). Irregular by default."""
    vol = profile["volatility"]
    factors = [_clamp(rng.gauss(1.0, vol), 0.35, 1.6) if vol else 1.0 for _ in range(12)]
    dry = False
    if year >= profile["dry_spell_from"] and rng.random() < profile["dry_spell_chance"]:
        dry = True
        start, length = rng.randint(0, 8), rng.randint(2, 4)
        low, high = profile["dry_spell_factor"]
        for m in range(start, start + length):
            factors[m] = rng.uniform(low, high)
    return factors, dry


def _open_year(state: Dict[str, Any]) -> None:
    """Year +1, inflation, income growth, yearly flags and the log reset. Phase becomes 'year'."""
    state["year"] += 1
    year = state["year"]
    profile = PROFILES[state["income_type"]]
    if year > 1:
        state["price_index"] = round(state["price_index"] * (1 + INFLATION_PCT / 100), 4)
        state["base_income"] = _round(state["base_income"] * (1 + profile["growth_pct"] / 100))
    state["flags"] = [f for f in state["flags"] if f not in YEARLY_FLAGS]
    state["log"] = _empty_log()
    state["log_year"] = year
    state["year_events"] = []
    state["year_gap_borrowed"] = 0.0
    state["phase"] = "year"
    refresh_unlocks(state)


def _run_months(state: Dict[str, Any]) -> Dict[str, Any]:
    """The 12 months of the current year: uneven income, auto-save, bills, essentials, gaps."""
    year = state["year"]
    profile = PROFILES[state["income_type"]]
    if state.get("log_year") != year:
        # Year 1 starts straight after Month 1, so the log still holds tutorial spending.
        for key, value in (state.get("tutorial_log") or {}).items():
            state["log"][key] = _round(max(0.0, state["log"].get(key, 0.0) - value))
        state["log_year"] = year

    rng = random.Random(f"{state['seed']}:{year}:income")
    factors, dry_spell = _month_factors(rng, profile, year)
    if dry_spell:
        state["flags"].append("dry_spell_this_year")
        state["happiness"] = _clamp(state["happiness"] - 5)

    bills = _round(FIXED_BILLS * state["price_index"])
    essentials = _round(ESSENTIALS * state["price_index"])
    months, incomes = [], []
    for number, factor in enumerate(factors, start=1):
        income = _round(state["base_income"] * factor)
        incomes.append(income)
        state["wallet"] = _round(state["wallet"] + income)
        state["log"]["income"] = _round(state["log"]["income"] + income)

        # pay yourself first, but never save money the month's bills need
        saved = _round(min(state["auto_save"], max(0.0, state["wallet"] - bills - essentials)))
        if saved > 0:
            state["wallet"] = _round(state["wallet"] - saved)
            _add_to_savings(state, saved)

        paid_a = _pay(state, bills, "bills", stress=False, source="shortfall")
        paid_b = _pay(state, essentials, "essentials", stress=False, source="shortfall")
        from_savings = _round(paid_a["savings"] + paid_b["savings"])
        borrowed = _round(paid_a["borrowed"] + paid_b["borrowed"])
        if borrowed:
            state["year_gap_borrowed"] = _round(state["year_gap_borrowed"] + borrowed)
            state["happiness"] = _clamp(state["happiness"] - 3)
        months.append({"month": number, "income": income, "saved": saved,
                       "from_savings": from_savings, "borrowed": borrowed})

    state["income_history"] = incomes
    state["happiness"] = _clamp(state["happiness"] + HAPPINESS_DRIFT)
    return {"year": year, "stage": get_stage(year), "months": months, "income_by_month": incomes,
            "income_summary": income_summary(state), "dry_spell": dry_spell,
            "borrowed_for_gaps": state["year_gap_borrowed"], "wallet": state["wallet"],
            "happiness": state["happiness"], "unlocked": state["unlocked"]}


def begin_year(state: Dict[str, Any]) -> Dict[str, Any]:
    """
    Opens the next year and runs its 12 months in one go (used by autoplay and by /game/next-year
    from the 'ready'/'report' phase). Takes a rewind snapshot first.
    """
    _require_phase(state, "ready", "report")
    if state["year"] >= MAX_YEAR:
        raise GameError("The game is finished.")
    _snapshot(state)
    _open_year(state)
    return _run_months(state)


def open_year(state: Dict[str, Any]) -> Dict[str, Any]:
    """
    Starts the next year's decision phase ('year'): Store, Bank, insurance and the event card are
    used before the months run. /game/next-year then calls simulate_year(). Takes a snapshot first.
    """
    _require_phase(state, "ready", "report")
    if state["year"] >= MAX_YEAR:
        raise GameError("The game is finished.")
    _snapshot(state)
    _open_year(state)
    return public_state(state)


def simulate_year(state: Dict[str, Any]) -> Dict[str, Any]:
    """Runs the current year's 12 months after the player's decisions (phase 'year'). Snapshot first."""
    _require_phase(state, "year")
    _snapshot(state)
    return _run_months(state)


def preview_deposit(product_id: str, amount: float, years: int) -> Dict[str, Any]:
    """'If you put Rs X here for Y years...' Uses formulas. An assumption, not a promise."""
    p = PRODUCTS[product_id]
    interest = calculate_compound_interest(amount, p["rate"], years)
    value = amount + interest
    return {"product": p["name"], "expected_value": _round(value),
            "expected_interest": interest,
            "buying_power_today": calculate_inflation_adjusted_value(value, INFLATION_PCT, years),
            "risk": p["risk"], "lock": p["lock"], "teaches": p["teaches"],
            "disclaimer": "Educational only. Simulations are assumptions, not promises."}


def deposit(state: Dict[str, Any], product_id: str, amount: float, term_years: Optional[int] = None) -> Dict[str, Any]:
    """Bank tab: move cash from the wallet into an unlocked product."""
    _require_phase(state, "year")
    if product_id not in PRODUCTS or product_id not in state["unlocked"]:
        raise GameError("That product is not unlocked yet.")
    amount = _round(amount)
    if amount <= 0:
        raise GameError("Enter an amount above zero.")
    if amount > state["wallet"]:
        raise GameError("Not enough cash in your wallet.")
    p = PRODUCTS[product_id]
    term = None
    if p["kind"] == "fixed":
        term = term_years or p["min_term"]
        if not p["min_term"] <= term <= p["max_term"]:
            raise GameError(f"Choose a term between {p['min_term']} and {p['max_term']} years.")
    state["wallet"] = _round(state["wallet"] - amount)
    if p["kind"] == "savings":
        _add_to_savings(state, amount)
    else:
        _new_holding(state, product_id, amount, term)
    return {"wallet": state["wallet"], "net_worth": net_worth(state)}


def withdraw(state: Dict[str, Any], holding_id: int, amount: Optional[float] = None) -> Dict[str, Any]:
    """Take money out. Breaking an FD early forfeits interest and costs a penalty (liquidity lesson)."""
    _require_phase(state, "year")
    h = next((x for x in state["holdings"] if x["id"] == holding_id), None)
    if h is None:
        raise GameError("Holding not found.")
    p = PRODUCTS[h["product"]]
    if p["kind"] == "fixed":
        penalty_pct = p.get("break_penalty_pct")
        if penalty_pct is None:
            raise GameError(f"{p['name']} is locked until it matures.")
        payout = _round(h["principal"] * (1 - penalty_pct / 100))
        lost = _round(h["amount"] - payout)
        state["holdings"].remove(h)
        state["wallet"] = _round(state["wallet"] + payout)
        return {"payout": payout, "lost_to_early_break": lost, "wallet": state["wallet"]}
    amount = h["amount"] if amount is None else min(_round(amount), h["amount"])
    share = amount / h["amount"] if h["amount"] else 0.0
    h["principal"] = _round(h["principal"] * (1 - share))
    h["amount"] = _round(h["amount"] - amount)
    state["wallet"] = _round(state["wallet"] + amount)
    if h["amount"] <= 0.01 and h["product"] != "savings_account":
        state["holdings"].remove(h)
    return {"payout": amount, "lost_to_early_break": 0.0, "wallet": state["wallet"]}


def buy_insurance(state: Dict[str, Any]) -> Dict[str, Any]:
    """Health insurance for this year. It softens medical emergencies (see covered_by in events)."""
    _require_phase(state, "year")
    if state["year"] < 1:
        raise GameError("Insurance unlocks in Year 1.")
    if "health_insurance" in state["flags"]:
        raise GameError("You already have insurance this year.")
    premium = _round(HEALTH_PREMIUM * state["price_index"])
    if state["wallet"] < premium:
        raise GameError("Not enough cash for the premium.")
    _pay(state, premium, "premiums", allow_borrow=False)
    state["flags"].append("health_insurance")
    return {"premium": premium, "wallet": state["wallet"]}


# --------------------------------------------------------------------------
# Events: surprise cards (choices) and emergencies (forced cost)
#
# events.json entry (surprise):
#   {"id","type":"surprise","text","min_year","max_year","weight","repeatable","unlocks_reel",
#    "choices":[{"label","requires_flag","effects":{"wallet","savings","happiness","credit_score",
#                "market_shock","sell_market","income_pct","income_type"},"set_flags":[],"clear_flags":[],"outcome"}]}
# events.json entry (emergency):
#   {"id","type":"emergency","text","min_year","cost","covered_by":{"health_insurance":0.85},"unlocks_reel"}
# --------------------------------------------------------------------------
EVENT_KINDS = ("regular", "emergency")


def is_emergency(event: Optional[Dict[str, Any]]) -> bool:
    """Forced bills and emergency-category choice cards both count as the year's emergency."""
    return bool(event) and (event.get("type") == "emergency" or event.get("category") == "emergency")


def year_had(state: Dict[str, Any], events: List[Dict[str, Any]], kind: str) -> bool:
    """Has this year already had a card of `kind` ('regular' or 'emergency')?"""
    by_id = {e["id"]: e for e in events}
    for record in state["year_events"]:
        emergency = record.get("type") == "emergency" or record.get("category") == "emergency" \
            or is_emergency(by_id.get(record.get("id")))
        if emergency == (kind == "emergency"):
            return True
    return False


def draw_event(state: Dict[str, Any], events: List[Dict[str, Any]], force_id: Optional[str] = None,
               kind: Optional[str] = None) -> Optional[Dict[str, Any]]:
    """
    Each year has two cards: one 'regular' (family, household, opportunity) and one 'emergency'.
    kind=None keeps the original rule (a single card of any kind per year).
    Same (seed, year, kind) always gives the same card, so rewinds replay it.
    """
    _require_phase(state, "year")
    if force_id:
        return next((e for e in events if e["id"] == force_id), None)
    if kind is None:
        if state["year_events"]:
            return None                              # already had this year's event
    elif kind not in EVENT_KINDS:
        raise GameError("Unknown event kind.")
    elif year_had(state, events, kind):
        return None                                  # already had this year's card of this kind
    year = state["year"]
    if kind:
        events = [e for e in events if is_emergency(e) == (kind == "emergency")]
    in_years = [e for e in events if e.get("min_year", 1) <= year <= e.get("max_year", MAX_YEAR)]
    pool = [e for e in in_years if e.get("repeatable") or e["id"] not in state["seen_events"]]
    if not pool and kind == "emergency":
        # Every emergency used up: allow ones not seen in the last 5 cards, so a year is never skipped.
        recent = set(state["seen_events"][-5:])
        pool = [e for e in in_years if e["id"] not in recent] or in_years
    eligible = []
    for event in pool:
        condition = event.get("condition", {})
        if condition.get("requires_flag") and condition["requires_flag"] not in state["flags"]:
            continue
        if condition.get("after_month") and year < condition["after_month"]:
            continue
        savings = _savings_balance(state)
        fund_cost = (FIXED_BILLS + ESSENTIALS) * state["price_index"]
        if (condition.get("emergency_fund_below_months")
                and savings >= fund_cost * condition["emergency_fund_below_months"]):
            continue
        if (condition.get("emergency_fund_at_least_months")
                and savings < fund_cost * condition["emergency_fund_at_least_months"]):
            continue
        eligible.append(event)
    pool = eligible
    if not pool:
        return None
    rng = random.Random(f"{state['seed']}:{year}:{'emergency' if kind == 'emergency' else 'event'}")
    return rng.choices(pool, weights=[e.get("weight", 1) for e in pool], k=1)[0]


def _apply_market_shock(state: Dict[str, Any], pct: float) -> None:
    for h in state["holdings"]:
        if PRODUCTS[h["product"]]["kind"] == "market":
            h["amount"] = _round(h["amount"] * (1 + pct / 100))
    for flag in ("crash_this_year", "market_recovery"):
        if flag not in state["flags"]:
            state["flags"].append(flag)


def _sell_all_market(state: Dict[str, Any]) -> float:
    total = 0.0
    for h in list(state["holdings"]):
        if PRODUCTS[h["product"]]["kind"] == "market":
            total += h["amount"]
            state["holdings"].remove(h)
    state["wallet"] = _round(state["wallet"] + total)
    return _round(total)


def apply_choice(state: Dict[str, Any], event: Dict[str, Any], choice_index: int) -> Dict[str, Any]:
    """Apply the player's choice on a surprise card. Takes a rewind snapshot first."""
    _require_phase(state, "year")
    choices = event.get("choices", [])
    if not 0 <= choice_index < len(choices):
        raise GameError("Invalid choice.")
    choice = choices[choice_index]
    required = choice.get("requires_flag")
    if required and required not in state["flags"]:
        raise GameError("You can't pick that option right now.")

    _snapshot(state)
    scale = state["price_index"]
    effects = choice.get("effects", {})
    income_before, events_before = state["log"]["income"], state["log"]["events"]

    if "market_shock" in effects:
        _apply_market_shock(state, effects["market_shock"])
    if effects.get("sell_market"):
        _sell_all_market(state)

    wallet_delta = effects.get("wallet", 0) * scale
    if wallet_delta < 0:
        _pay(state, -wallet_delta, "events")
    elif wallet_delta > 0:
        state["wallet"] = _round(state["wallet"] + wallet_delta)
        state["log"]["income"] = _round(state["log"]["income"] + wallet_delta)

    savings_delta = effects.get("savings", 0) * scale
    if savings_delta < 0:
        _pay(state, -savings_delta, "events", savings_first=True)
    elif savings_delta > 0:
        _add_to_savings(state, savings_delta)

    if "income_pct" in effects:                    # e.g. a new skill: +20 means 20% more income
        state["base_income"] = _round(state["base_income"] * (1 + effects["income_pct"] / 100))
    if effects.get("income_type") in PROFILES:     # e.g. moving to a salaried job
        state["income_type"] = effects["income_type"]
    state["happiness"] = _clamp(state["happiness"] + effects.get("happiness", 0))
    state["credit_score"] = _clamp(state["credit_score"] + effects.get("credit_score", 0), 300, 900)
    for flag in choice.get("set_flags", []):
        if flag not in state["flags"]:
            state["flags"].append(flag)
    state["flags"] = [f for f in state["flags"] if f not in choice.get("clear_flags", [])]

    money = _round((state["log"]["income"] - income_before) - (state["log"]["events"] - events_before))
    state["seen_events"].append(event["id"])
    state["year_events"].append({"id": event["id"], "choice": choice["label"], "money": money,
                                 "category": event.get("category")})
    return {"outcome": choice.get("outcome", ""), "unlocks_reel": event.get("unlocks_reel"),
            "state": public_state(state)}


def resolve_emergency(state: Dict[str, Any], event: Dict[str, Any]) -> Dict[str, Any]:
    """
    Forced cost. Paid from savings first, then wallet, then a loan. Returns the cost with and
    without cover so the year-end report can show why insurance / an emergency fund matters.
    """
    _require_phase(state, "year")
    _snapshot(state)
    gross = _round(event["cost"] * state["price_index"])
    cover = max((frac for flag, frac in event.get("covered_by", {}).items() if flag in state["flags"]), default=0.0)
    net = _round(gross * (1 - cover))
    paid = _pay(state, net, "events", savings_first=True)
    state["happiness"] = _clamp(state["happiness"] - 4 - (8 if paid["borrowed"] else 0))
    state["seen_events"].append(event["id"])
    record = {"id": event["id"], "type": "emergency", "cost_without_cover": gross, "cost_you_paid": net,
              "from_savings": paid["savings"], "from_wallet": paid["wallet"], "borrowed": paid["borrowed"]}
    state["year_events"].append(record)
    return {**record, "unlocks_reel": event.get("unlocks_reel"), "state": public_state(state)}


# --------------------------------------------------------------------------
# Scam or Not (P4's routes call this)
# scams.json entry: {"id","text","is_scam","red_flags":[],"explanation","loss"}
# --------------------------------------------------------------------------
def answer_scam(state: Dict[str, Any], scam: Dict[str, Any], says_scam: bool) -> Dict[str, Any]:
    stats = state["scam_stats"]
    stats["seen"] += 1
    correct = bool(says_scam) == bool(scam["is_scam"])
    loss = 0.0
    if correct:
        stats["correct"] += 1
        stats["streak"] += 1
        state["happiness"] = _clamp(state["happiness"] + 2)
    else:
        stats["streak"] = 0
        if scam["is_scam"]:                       # fell for it
            loss = _round(scam.get("loss", 0) * state["price_index"])
            if loss:
                _pay(state, min(loss, _liquid(state)), "events", savings_first=False, allow_borrow=False)
            state["happiness"] = _clamp(state["happiness"] - 5)
        else:                                     # called a real message a scam
            state["happiness"] = _clamp(state["happiness"] - 2)
    return {"correct": correct, "is_scam": scam["is_scam"], "red_flags": scam.get("red_flags", []),
            "explanation": scam.get("explanation", ""), "money_lost": loss,
            "streak": stats["streak"], "scam_spotter_badge": stats["streak"] >= 3}


# --------------------------------------------------------------------------
# Year end
# --------------------------------------------------------------------------
def _annual_return(state: Dict[str, Any], product: Dict[str, Any], rng: random.Random) -> float:
    if product["kind"] != "market":
        return product["rate"]
    if "crash_this_year" in state["flags"]:
        return 0.0                                # the crash already hit mid-year
    r = _clamp(rng.gauss(product["rate"], product["volatility"]), -35.0, 45.0)
    if "market_recovery" in state["flags"]:
        r += 10.0                                 # holding through a dip pays off
    return r


def _amortize_year(balance: float, annual_rate: float, emi: float):
    """Run 12 monthly EMI payments. Returns (new_balance, total_paid)."""
    r = annual_rate / 12.0 / 100.0
    paid = 0.0
    for _ in range(12):
        if balance <= 0.5:
            break
        balance *= 1 + r
        payment = min(emi, balance)
        balance -= payment
        paid += payment
    return _round(max(balance, 0.0)), _round(paid)


def _pick_lesson(state: Dict[str, Any]) -> str:
    emergencies = [e for e in state["year_events"] if e.get("type") == "emergency"]
    gap = state["year_gap_borrowed"] > 0
    locked = any(PRODUCTS[h["product"]]["kind"] == "fixed" for h in state["holdings"])
    if any(e["borrowed"] > 0 for e in emergencies):
        return "emergency_fund"
    if gap and locked:
        return "liquidity"
    if gap or ("dry_spell_this_year" in state["flags"] and "has_emergency_fund" not in state["flags"]):
        return "irregular_income"
    if "missed_emi" in state["flags"]:
        return "credit_score"
    if emergencies and "health_insurance" not in state["flags"]:
        return "insurance"
    if state["log"]["income"] and state["log"]["wants"] / state["log"]["income"] > 0.15:
        return "needs_vs_wants"
    if state["wallet"] > state["base_income"] * 3:
        return "inflation"                       # lots of idle cash
    return "compound_interest"


def end_year(state: Dict[str, Any]) -> Dict[str, Any]:
    """Interest, maturities, loan EMIs, burnout check, then the year-end report."""
    _require_phase(state, "year")
    year = state["year"]
    log = state["log"]
    rng = random.Random(f"{state['seed']}:{year}:returns")
    maturities = []

    for h in list(state["holdings"]):
        product = PRODUCTS[h["product"]]
        rate = _annual_return(state, product, rng)
        gain = _round(h["amount"] * rate / 100.0)
        h["amount"] = _round(h["amount"] + gain)
        log["returns"] = _round(log["returns"] + gain)
        if product["kind"] == "fixed" and year >= h["start_year"] + h["term_years"] - 1:
            state["wallet"] = _round(state["wallet"] + h["amount"])
            maturities.append({"product": product["name"], "amount": h["amount"]})
            state["holdings"].remove(h)
    if "market_recovery" in state["flags"] and "crash_this_year" not in state["flags"]:
        state["flags"].remove("market_recovery")

    had_loans, missed = bool(state["loans"]), False
    for loan in list(state["loans"]):
        new_balance, paid = _amortize_year(loan["balance"], loan["rate"], loan["emi"])
        if _liquid(state) >= paid:
            _pay(state, paid, "loan_payments", allow_borrow=False)
            loan["balance"] = new_balance
        else:
            missed = True                         # unpaid: interest piles up
            loan["balance"] = _round(loan["balance"] * (1 + loan["rate"] / 100.0))
        if loan["balance"] <= 0.5:
            state["loans"].remove(loan)
    if not state["loans"] and "has_loan" in state["flags"]:
        state["flags"].remove("has_loan")
    if missed:
        state["credit_score"] = _clamp(state["credit_score"] - 40, 300, 900)
        state["happiness"] = _clamp(state["happiness"] - 8)
        if "missed_emi" not in state["flags"]:
            state["flags"].append("missed_emi")
    else:
        state["credit_score"] = _clamp(state["credit_score"] + (10 if had_loans else 3), 300, 900)

    # 3 months of expenses in a savings account counts as an emergency fund
    three_months = 3 * (FIXED_BILLS + ESSENTIALS) * state["price_index"]
    if _savings_balance(state) >= three_months:
        if "has_emergency_fund" not in state["flags"]:
            state["flags"].append("has_emergency_fund")
    elif "has_emergency_fund" in state["flags"]:
        state["flags"].remove("has_emergency_fund")

    burnout = state["happiness"] < BURNOUT_BELOW
    if burnout:                                   # forced costly treat
        _pay(state, 3_000 * state["price_index"], "wants")
        state["happiness"] = _clamp(state["happiness"] + 20)

    nw = net_worth(state)
    previous_nw = state["history"][-1]["net_worth"] if state["history"] else None
    warnings = []
    if burnout:
        warnings.append("Burnout card: you were so low on happiness that you needed a costly treat.")
    if state["happiness"] > HIGH_HAPPINESS and previous_nw is not None and nw < previous_nw:
        warnings.append("Your happiness is high, but your net worth is falling. Watch your spending.")

    expenses = {k: log[k] for k in ("bills", "essentials", "needs", "wants", "events", "premiums", "loan_payments")}
    total_expenses = _round(sum(expenses.values()))
    income_total = _round(log["income"] + log["returns"])
    lesson_key = _pick_lesson(state)
    lesson_text, reel = LESSONS[lesson_key]

    report = {
        "year": year, "stage": get_stage(year),
        "income": log["income"], "income_by_month": state["income_history"],
        "income_summary": income_summary(state), "borrowed_for_gaps": state["year_gap_borrowed"],
        "investment_returns": log["returns"],
        "expenses": expenses, "total_expenses": total_expenses,
        "surplus_or_deficit": _round(income_total - total_expenses),   # negative = deficit
        "maturities": maturities, "events": state["year_events"],
        "net_worth": nw,
        "net_worth_in_year1_rupees": calculate_inflation_adjusted_value(nw, INFLATION_PCT, year - 1),
        "happiness": state["happiness"], "credit_score": state["credit_score"],
        "loans_outstanding": _round(sum(l["balance"] for l in state["loans"])),
        "warnings": warnings, "lesson": lesson_text, "suggested_reel": reel,
    }
    state["history"].append({"year": year, "net_worth": nw, "happiness": state["happiness"]})
    state["phase"] = "finished" if year >= MAX_YEAR else "report"
    if state["phase"] == "finished":
        report["final"] = final_score(state)
    return report


def final_score(state: Dict[str, Any]) -> Dict[str, Any]:
    """Raw scores. The design doc ranks net worth and happiness across players; do that in the
    dashboard route by comparing these numbers with other students in the class."""
    nw = net_worth(state)
    nw_score = _clamp(100 * nw / NET_WORTH_TARGET)
    return {"net_worth": nw, "happiness": state["happiness"],
            "composite": round(0.6 * nw_score + 0.4 * state["happiness"], 1),
            "scam_accuracy": (round(100 * state["scam_stats"]["correct"] / state["scam_stats"]["seen"])
                              if state["scam_stats"]["seen"] else None),
            "rewinds_used": state["rewinds"]}


# --------------------------------------------------------------------------
# Demo helper: jump ahead with a sensible "autopilot" student
# --------------------------------------------------------------------------
def autoplay(state: Dict[str, Any], target_year: int, events: Optional[List[Dict[str, Any]]] = None,
             save_ratio: float = 0.3, auto_save: float = 800) -> Dict[str, Any]:
    """Debug / demo: play years automatically until `target_year` so you can show Year 8 on stage."""
    events = events if events is not None else load_content("events")
    if state["phase"] == "tutorial":
        finish_month_one(state)
    set_auto_save(state, auto_save)
    while state["phase"] in ("ready", "report", "year") and state["year"] < min(target_year, MAX_YEAR):
        if state["phase"] == "year":          # Year 1 is already open after Month 1
            simulate_year(state)
        else:
            begin_year(state)
        save = _round(state["wallet"] * save_ratio)
        if save > 0:
            deposit(state, "savings_account", save)
        for kind in EVENT_KINDS:
            event = draw_event(state, events, kind=kind)
            if not event:
                continue
            if event.get("type") == "emergency":
                resolve_emergency(state, event)
            else:
                idx = next((i for i, c in enumerate(event["choices"])
                            if c.get("requires_flag") in (None, *state["flags"])), 0)
                apply_choice(state, event, idx)
        end_year(state)
    return public_state(state)