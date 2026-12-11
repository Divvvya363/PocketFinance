"""
backend/services/formulas.py
Core financial formulas for Life in Motion (Vanguard 20-Year Game).
Covers:
- Signed budgeting surplus/deficit calculation
- Net worth computations
- Simple and compound interest
- Loan servicing (EMI & total interest cost)
- Target goal savings breakdowns
- Unit pricing and inflation-adjusted value
"""

from typing import Dict, Optional


def calculate_surplus(income: float, expenses: float) -> float:
    """
    Computes net monthly cashflow (signed value).
    Returns positive value for surplus, negative value for deficit.
    """
    return round(income - expenses, 2)


def calculate_net_worth(wallet: float, holdings: Dict[str, float], debts: Optional[Dict[str, float]] = None) -> float:
    """
    Computes total Net Worth:
    Net Worth = Liquid Cash (wallet) + Total Assets (holdings) - Total Liabilities (debts)
    """
    total_assets = wallet + sum(holdings.values())
    total_liabilities = sum(debts.values()) if debts else 0.0
    return round(total_assets - total_liabilities, 2)


def calculate_simple_interest(principal: float, annual_rate: float, years: float = 1.0) -> float:
    """
    Formula: SI = P * R * T / 100
    Returns interest earned on basic instruments.
    """
    if principal <= 0 or annual_rate <= 0 or years <= 0:
        return 0.0
    interest = principal * (annual_rate / 100.0) * years
    return round(interest, 2)


def calculate_compound_interest(
    principal: float,
    annual_rate: float,
    years: float = 1.0,
    compounds_per_year: int = 1
) -> float:
    """
    Formula: A = P * (1 + r/n)^(n*t)
    Returns: Interest Earned (A - P)
    Used for safe fixed products (FD, RD, savings accounts).
    """
    if principal <= 0 or annual_rate <= 0 or years <= 0:
        return 0.0
    rate_factor = annual_rate / (100.0 * compounds_per_year)
    total_amount = principal * ((1.0 + rate_factor) ** (compounds_per_year * years))
    return round(total_amount - principal, 2)


def calculate_recurring_deposit_maturity(
    monthly_deposit: float,
    annual_rate: float,
    tenure_months: int
) -> float:
    """
    Computes cumulative maturity for a Recurring Deposit (RD).
    Applies monthly compounding per standard Indian banking practices.
    """
    if monthly_deposit <= 0 or tenure_months <= 0:
        return 0.0
    monthly_rate = (annual_rate / 12.0) / 100.0
    total = 0.0
    for month in range(1, tenure_months + 1):
        total += monthly_deposit * ((1.0 + monthly_rate) ** (tenure_months - month + 1))
    return round(total, 2)


def calculate_emi(principal: float, annual_rate: float, tenure_months: int) -> float:
    """
    Formula: EMI = [P * r * (1 + r)^n] / [(1 + r)^n - 1]
    r = monthly interest rate (annual_rate / 12 / 100)
    n = tenure in months
    """
    if principal <= 0 or tenure_months <= 0:
        return 0.0
    r = (annual_rate / 12.0) / 100.0
    if r == 0:
        return round(principal / tenure_months, 2)
    emi = principal * r * ((1.0 + r) ** tenure_months) / (((1.0 + r) ** tenure_months) - 1.0)
    return round(emi, 2)


def calculate_total_loan_cost(emi: float, months: int, principal: float) -> float:
    """
    Computes total extra interest paid over the life of a loan.
    Used for comparing short-term vs long-term EMI tenures on student loans:
    Total Interest Cost = (EMI * months) - Principal
    """
    if emi <= 0 or months <= 0 or principal <= 0:
        return 0.0
    total_cost = (emi * months) - principal
    return round(max(0.0, total_cost), 2)


def monthly_saving_for_goal(goal_amount: float, months_left: int) -> float:
    """
    Calculates the exact amount a student needs to set aside each month
    to hit a financial target (e.g., college exam fee, vocational tool kit).
    """
    if goal_amount <= 0 or months_left <= 0:
        return 0.0
    return round(goal_amount / months_left, 2)


def calculate_inflation_adjusted_value(amount: float, inflation_rate: float, years: float) -> float:
    """
    Computes the real purchasing power of cash eroded by inflation.
    Real Value = Amount / (1 + inflation_rate)^years
    """
    if amount <= 0 or years <= 0:
        return amount
    rate_factor = 1.0 + (inflation_rate / 100.0)
    real_value = amount / (rate_factor ** years)
    return round(real_value, 2)


def calculate_unit_price(total_cost: float, units: float) -> float:
    """
    Computes cost per unit for shopping comparison decisions (Store tab/mini-game).
    """
    if units <= 0:
        return 0.0
    return round(total_cost / units, 2)