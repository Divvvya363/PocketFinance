// Mirror of backend/services/formulas.py. Keep the two files in step.
const r2 = (x) => Math.round(Number(x) * 100) / 100;

export function calculateNetWorth(wallet, holdings = {}, debts = {}) {
  const assets = wallet + Object.values(holdings).reduce((a, b) => a + b, 0);
  const liabilities = Object.values(debts).reduce((a, b) => a + b, 0);
  return r2(assets - liabilities);
}

export function calculateSimpleInterest(principal, annualRate, years = 1) {
  if (principal <= 0 || annualRate <= 0 || years <= 0) return 0;
  return r2(principal * (annualRate / 100) * years);
}

export function calculateCompoundInterest(principal, annualRate, years = 1, compoundsPerYear = 1) {
  if (principal <= 0 || annualRate <= 0 || years <= 0) return 0;
  const factor = annualRate / (100 * compoundsPerYear);
  return r2(principal * (1 + factor) ** (compoundsPerYear * years) - principal);
}

export function calculateEmi(principal, annualRate, tenureMonths) {
  if (principal <= 0 || tenureMonths <= 0) return 0;
  const r = annualRate / 12 / 100;
  if (r === 0) return r2(principal / tenureMonths);
  return r2((principal * r * (1 + r) ** tenureMonths) / ((1 + r) ** tenureMonths - 1));
}

export function calculateInflationAdjustedValue(amount, inflationRate, years) {
  if (amount <= 0 || years <= 0) return amount;
  return r2(amount / (1 + inflationRate / 100) ** years);
}

export function monthlySavingForGoal(goal, monthsLeft) {
  if (goal <= 0 || monthsLeft <= 0) return 0;
  return r2(goal / monthsLeft);
}

export function calculateUnitPrice(totalCost, units) {
  if (units <= 0) return 0;
  return r2(totalCost / units);
}
