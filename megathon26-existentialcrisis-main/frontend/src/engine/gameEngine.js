// JavaScript mirror of backend/services/game_engine.py (Life in Motion, 20-year game).
// Used to validate moves before calling the API and to keep
// the game playable when a backend route refuses a step its own rules allow.
// Educational only. Simulations are assumptions, not promises.
import eventsContent from "../content/events.json";
import scamsContent from "../content/scams.json";
import reelsContent from "../content/reels.json";
import {
  calculateCompoundInterest, calculateEmi, calculateInflationAdjustedValue, calculateNetWorth,
} from "./formulas.js";

export const EVENTS = Array.isArray(eventsContent) ? eventsContent : [];
export const SCAMS = Array.isArray(scamsContent) ? scamsContent : [];
export const REELS = Array.isArray(reelsContent) ? reelsContent : [];

// ---- Tuning knobs (copied from game_engine.py) ----
export const MAX_YEAR = 20;
export const START_INCOME = 15_000;
export const FIXED_BILLS = 5_000;
export const ESSENTIALS = 6_000;
export const INFLATION_PCT = 5.0;
export const START_HAPPINESS = 70;
export const HAPPINESS_DRIFT = -10;
export const BURNOUT_BELOW = 30;
export const HIGH_HAPPINESS = 85;
export const INSURANCE_PREMIUM = 2_500;
export const LOAN_RATE_PCT = 24.0;
export const NET_WORTH_TARGET = 1_500_000;
export const MAX_SNAPSHOTS = 5;

export const STAGES = [
  { id: 0, name: "Budget basics", years: [0, 0] },
  { id: 1, name: "Safety first", years: [1, 3] },
  { id: 2, name: "Long-term and tax", years: [4, 7] },
  { id: 3, name: "Market investing", years: [8, 12] },
  { id: 4, name: "Wealth building", years: [13, 20] },
];

// Same as PROFILES in game_engine.py: the four join-screen income choices, then older job profiles.
export const PROFILES = {
  volatile_low: { label: "Volatile, lower income", base_income: 14_200, volatility: 0.32, growth_pct: 5, dry_spell_chance: 0.15, dry_spell_factor: [0.35, 0.6], dry_spell_from: 2 },
  volatile_high: { label: "Volatile, higher income", base_income: 15_400, volatility: 0.32, growth_pct: 5, dry_spell_chance: 0.15, dry_spell_factor: [0.35, 0.6], dry_spell_from: 2 },
  steady_low: { label: "Steady, lower income", base_income: 14_200, volatility: 0.06, growth_pct: 5, dry_spell_chance: 0.05, dry_spell_factor: [0.5, 0.7], dry_spell_from: 4 },
  steady_comfortable: { label: "Steady, comfortable income", base_income: 15_000, volatility: 0.06, growth_pct: 5, dry_spell_chance: 0.05, dry_spell_factor: [0.5, 0.7], dry_spell_from: 4 },
  daily_wage: { label: "Daily wage work", volatility: 0.35, growth_pct: 4, dry_spell_chance: 0.2, dry_spell_factor: [0.25, 0.5], dry_spell_from: 2 },
  gig: { label: "Gig / part-time work", volatility: 0.3, growth_pct: 5, dry_spell_chance: 0.15, dry_spell_factor: [0.25, 0.5], dry_spell_from: 2 },
  small_business: { label: "Small business (auto, tailoring, shop)", volatility: 0.25, growth_pct: 6, dry_spell_chance: 0.12, dry_spell_factor: [0.3, 0.55], dry_spell_from: 2 },
  salaried: { label: "Fixed salary (later in life)", volatility: 0.0, growth_pct: 8, dry_spell_chance: 0.06, dry_spell_factor: [0.0, 0.0], dry_spell_from: 4 },
};
export const INCOME_CHOICES = ["volatile_low", "volatile_high", "steady_low", "steady_comfortable"];
export const DEFAULT_PROFILE = "gig";

export const PRODUCTS = {
  savings_account: { name: "Savings account", kind: "savings", unlock_year: 0, rate: 3.0, risk: "None", lock: "None", teaches: "Safe place for cash; loses value to inflation" },
  fd: { name: "Fixed deposit (FD)", kind: "fixed", unlock_year: 1, rate: 7.0, min_term: 1, max_term: 5, break_penalty_pct: 1.0, risk: "Very low", lock: "Chosen term; penalty if broken early", teaches: "Fixed interest vs access to money" },
  rd: { name: "Recurring deposit (RD)", kind: "fixed", unlock_year: 1, rate: 6.5, min_term: 1, max_term: 5, break_penalty_pct: 1.0, risk: "Very low", lock: "Chosen term; penalty if broken early", teaches: "Build a deposit with regular contributions" },
  ppf: { name: "Public provident fund (PPF)", kind: "fixed", unlock_year: 4, rate: 7.1, min_term: 15, max_term: 15, break_penalty_pct: null, risk: "Very low", lock: "15 years", teaches: "Long-term tax-free compounding" },
  index_fund: { name: "Index fund", kind: "market", unlock_year: 8, rate: 11.0, volatility: 14.0, risk: "Medium", lock: "None", teaches: "Low-cost investing that tracks the market" },
  mutual_fund: { name: "Mutual fund", kind: "market", unlock_year: 8, rate: 10.0, volatility: 12.0, risk: "Low to high by fund type", lock: "None", teaches: "Pooled, professionally managed investing" },
  direct_stocks: { name: "Direct stocks", kind: "market", unlock_year: 13, rate: 12.0, volatility: 25.0, risk: "High", lock: "None", teaches: "Company research, concentration risk" },
};

export const STORE_ITEMS = [
  { id: "groceries", name: "Month's groceries", category: "need", cost: 4_500, happiness: 0, tutorial_only: true },
  { id: "transport", name: "Bus pass", category: "need", cost: 1_500, happiness: 0, tutorial_only: true },
  { id: "books", name: "Study books", category: "need", cost: 800, happiness: 2 },
  { id: "outing", name: "Outing with friends", category: "want", cost: 300, happiness: 8 },
  { id: "clothes", name: "New clothes", category: "want", cost: 1_200, happiness: 10 },
  { id: "hobby", name: "Hobby class", category: "want", cost: 500, happiness: 7 },
  { id: "phone_upgrade", name: "Phone upgrade", category: "want", cost: 8_000, happiness: 15 },
];

export const LESSONS = {
  emergency_fund: ["An emergency fund keeps you from borrowing when trouble hits.", "emergency_fund"],
  insurance: ["Insurance pays most of a big bill, so your savings stay safe.", "insurance"],
  credit_score: ["Missed EMIs lower your credit score and make future loans costlier.", "credit_score"],
  needs_vs_wants: ["Wants raise happiness, but too many drain your savings. Plan them.", "needs_vs_wants"],
  irregular_income: ["Budget on your thin months, not your best month.", "irregular_income"],
  liquidity: ["Money locked in an FD can't help in a thin month. Keep some cash you can reach.", "liquidity"],
  inflation: ["Cash that sits idle loses buying power every year.", "inflation"],
  compound_interest: ["Start early. Time does the work on your money.", "compound_interest"],
};

const YEARLY_FLAGS = new Set(["health_insurance", "crash_this_year", "dry_spell_this_year"]);

export class GameError extends Error {}

// ---- helpers ----
const r2 = (x) => Math.round(Number(x) * 100) / 100;
const clamp = (x, low = 0, high = 100) => Math.max(low, Math.min(high, x));
const deep = (x) => JSON.parse(JSON.stringify(x));
const emptyLog = () => ({ income: 0, bills: 0, essentials: 0, needs: 0, wants: 0, events: 0, premiums: 0, loan_payments: 0, returns: 0 });

// Seeded RNG so (seed, year) always gives the same draws, like random.Random(f"{seed}:{year}:...").
function hashString(text) {
  let h1 = 0xdeadbeef ^ text.length;
  let h2 = 0x41c6ce57 ^ text.length;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  return h1 >>> 0;
}
export function seededRng(key) {
  let a = hashString(String(key));
  const random = () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    random,
    uniform: (lo, hi) => lo + (hi - lo) * random(),
    randint: (lo, hi) => lo + Math.floor(random() * (hi - lo + 1)),
    gauss: (mu, sigma) => {
      const u = 1 - random();
      const v = random();
      return mu + sigma * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    },
    choice: (pool, weights) => {
      const total = weights.reduce((a, b) => a + b, 0);
      let pick = random() * total;
      for (let i = 0; i < pool.length; i += 1) { pick -= weights[i]; if (pick < 0) return pool[i]; }
      return pool[pool.length - 1];
    },
  };
}

export function getStage(year) {
  return STAGES.find((s) => s.years[0] <= year && year <= s.years[1]) || STAGES[STAGES.length - 1];
}
function requirePhase(state, ...phases) {
  if (!phases.includes(state.phase)) throw new GameError(`Not allowed right now (game is in '${state.phase}' phase).`);
}

// ---- holdings ----
export function savingsBalance(state) {
  return r2((state.holdings || []).filter((h) => h.product === "savings_account").reduce((a, h) => a + h.amount, 0));
}
const liquid = (state) => r2(state.wallet + savingsBalance(state));
function newHolding(state, product, amount, term = null) {
  state.next_id += 1;
  const holding = { id: state.next_id, product, principal: r2(amount), amount: r2(amount), start_year: state.year, term_years: term };
  state.holdings.push(holding);
  return holding;
}
function addToSavings(state, amount) {
  const h = state.holdings.find((x) => x.product === "savings_account");
  if (h) { h.amount = r2(h.amount + amount); h.principal = r2(h.principal + amount); return; }
  newHolding(state, "savings_account", amount);
}
function takeFromSavings(state, amount) {
  let taken = 0;
  state.holdings.forEach((h) => {
    if (h.product !== "savings_account") return;
    const t = Math.min(h.amount, amount - taken);
    h.amount = r2(h.amount - t);
    h.principal = r2(Math.max(0, h.principal - t));
    taken += t;
  });
  return r2(taken);
}
export function netWorth(state) {
  const assets = {};
  (state.holdings || []).forEach((h) => { assets[h.product] = (assets[h.product] || 0) + h.amount; });
  const debts = {};
  (state.loans || []).forEach((loan, i) => { debts[`loan_${i}`] = loan.balance; });
  return calculateNetWorth(state.wallet, assets, debts);
}

// ---- money movement ----
export function borrow(state, amount, years = 2, disburse = true, source = "emergency") {
  for (const loan of state.loans) {
    if (loan.source === source && loan.year_taken === state.year) {
      loan.balance = r2(loan.balance + amount);
      loan.emi = calculateEmi(loan.balance, loan.rate, loan.years_left * 12);
      if (disburse) state.wallet = r2(state.wallet + amount);
      return loan;
    }
  }
  const rate = LOAN_RATE_PCT + (state.credit_score < 650 ? 4 : 0);
  const loan = { source, year_taken: state.year, balance: r2(amount), rate, emi: calculateEmi(amount, rate, years * 12), years_left: years };
  state.loans.push(loan);
  if (disburse) state.wallet = r2(state.wallet + amount);
  if (!state.flags.includes("has_loan")) state.flags.push("has_loan");
  return loan;
}

function pay(state, amount, category, { savingsFirst = false, allowBorrow = true, stress = true, source = "emergency" } = {}) {
  let remaining = r2(amount);
  const result = { wallet: 0, savings: 0, borrowed: 0 };
  for (const from of savingsFirst ? ["savings", "wallet"] : ["wallet", "savings"]) {
    if (remaining <= 0) break;
    let take;
    if (from === "wallet") { take = Math.min(state.wallet, remaining); state.wallet = r2(state.wallet - take); }
    else take = takeFromSavings(state, remaining);
    result[from] = r2(take);
    remaining = r2(remaining - take);
  }
  if (remaining > 0) {
    if (!allowBorrow) throw new GameError("Not enough money.");
    // game_engine.py passes the loop variable here (it shadows `source`), so the loan source is "savings" or "wallet".
    borrow(state, remaining, 2, false, savingsFirst ? "wallet" : "savings");
    result.borrowed = remaining;
    if (stress) state.happiness = clamp(state.happiness - 5);
  }
  state.log[category] = r2((state.log[category] || 0) + amount);
  void source;
  return result;
}

// ---- state, snapshots, rewind ----
export function newState(nickname = "", seed = null, incomeType = DEFAULT_PROFILE) {
  const startIncome = PROFILES[incomeType]?.base_income ?? START_INCOME;
  const state = {
    nickname, seed: seed ?? 1 + Math.floor(Math.random() * 999_999), year: 0, phase: "tutorial",
    wallet: startIncome, income_type: incomeType, base_income: startIncome, income_history: [startIncome],
    auto_save: 0, year_gap_borrowed: 0, happiness: START_HAPPINESS, credit_score: 700, price_index: 1.0,
    holdings: [], loans: [], unlocked: [], flags: [], seen_events: [], next_id: 0, log: emptyLog(),
    year_events: [], scam_stats: { seen: 0, correct: 0, streak: 0 }, history: [], snapshots: [], rewinds: 0,
  };
  pay(state, FIXED_BILLS, "bills", { allowBorrow: false });
  refreshUnlocks(state);
  return state;
}

// Builds an engine state from the server's public_state (which hides seed and snapshots).
export function fromPublicState(view, { seed, snapshots = [] } = {}) {
  const state = deep(view || {});
  ["net_worth", "savings_balance", "stage", "can_rewind"].forEach((key) => delete state[key]);
  state.seed = seed ?? state.seed ?? 1 + Math.floor(Math.random() * 999_999);
  state.snapshots = snapshots;
  state.log = { ...emptyLog(), ...(state.log || {}) };
  state.holdings = state.holdings || [];
  state.loans = state.loans || [];
  state.flags = state.flags || [];
  state.unlocked = state.unlocked || [];
  state.seen_events = state.seen_events || [];
  state.year_events = state.year_events || [];
  state.history = state.history || [];
  state.scam_stats = state.scam_stats || { seen: 0, correct: 0, streak: 0 };
  state.income_history = state.income_history || [];
  return state;
}

export function publicState(state) {
  const { snapshots, seed, ...view } = state;
  return { ...deep(view), net_worth: netWorth(state), savings_balance: savingsBalance(state), stage: getStage(state.year), can_rewind: Boolean(snapshots && snapshots.length) };
}

function snapshot(state) {
  const { snapshots, ...rest } = state;
  state.snapshots = [...(snapshots || []), deep(rest)].slice(-MAX_SNAPSHOTS);
}

export function rewind(state) {
  if (!state.snapshots?.length) throw new GameError("Nothing to rewind to.");
  const snap = state.snapshots[state.snapshots.length - 1];
  const remaining = state.snapshots.slice(0, -1);
  const rewinds = (state.rewinds || 0) + 1;
  Object.keys(state).forEach((key) => delete state[key]);
  Object.assign(state, deep(snap), { snapshots: remaining, rewinds });
  return publicState(state);
}

// ---- unlocks ----
export function productUnlockYear(state, productId) {
  let year = PRODUCTS[productId].unlock_year;
  if ((state.flags || []).includes(`reel:${productId}`)) year -= 1;
  return Math.max(year, 0);
}
export function refreshUnlocks(state) {
  state.unlocked = Object.keys(PRODUCTS).filter((pid) => state.year >= productUnlockYear(state, pid));
  if ((state.flags || []).includes("reel:insurance")) state.unlocked.push("insurance");
}
export function markReelWatched(state, concept) {
  const flag = `reel:${concept}`;
  if (!state.flags.includes(flag)) state.flags.push(flag);
  refreshUnlocks(state);
  return { unlocked: state.unlocked };
}
export function availableProducts(state) {
  return Object.entries(PRODUCTS).map(([id, p]) => ({
    id, name: p.name, kind: p.kind, rate: p.rate, risk: p.risk, lock: p.lock, teaches: p.teaches,
    min_term: p.min_term, max_term: p.max_term, break_penalty_pct: p.break_penalty_pct,
    unlocked: (state.unlocked || []).includes(id), unlocks_in_year: productUnlockYear(state, id),
  }));
}

// ---- Month 1 tutorial ----
export function storeCatalogue(state) {
  const tutorial = state.phase === "tutorial";
  return STORE_ITEMS.filter((item) => !(item.tutorial_only && !tutorial)).map((item) => ({ ...item, cost: r2(item.cost * state.price_index) }));
}
export function buy(state, itemId) {
  requirePhase(state, "tutorial", "year");
  const item = storeCatalogue(state).find((i) => i.id === itemId);
  if (!item) throw new GameError("That item is not in the store.");
  if (state.wallet < item.cost) throw new GameError("Not enough cash in your wallet.");
  state.wallet = r2(state.wallet - item.cost);
  const category = item.category === "need" ? "needs" : "wants";
  state.log[category] = r2(state.log[category] + item.cost);
  state.happiness = clamp(state.happiness + item.happiness);
  return { item: item.name, cost: item.cost, happiness_change: item.happiness, wallet: state.wallet, happiness: state.happiness };
}
// Matches the current backend: finishing Month 1 moves straight to Year 1 in the "year" phase.
export function finishMonthOne(state) {
  requirePhase(state, "tutorial");
  const { log } = state;
  const income = state.base_income;
  const expenses = r2(log.bills + log.needs + log.wants);
  state.tutorial_log = { bills: log.bills, needs: log.needs, wants: log.wants };
  const savings = r2(income - expenses);
  state.phase = "year";
  state.year = 1;
  state.tutorial_report = { income, expenses, savings };
  refreshUnlocks(state);
  return {
    income, expenses, savings,
    pie: { bills: log.bills, needs: log.needs, wants: log.wants },
    message: `Income ₹${income.toLocaleString("en-IN")} - Expenses ₹${expenses.toLocaleString("en-IN")} = Savings ₹${savings.toLocaleString("en-IN")}.`,
  };
}

// ---- yearly loop ----
export function setAutoSave(state, monthlyAmount) {
  if (state.phase === "finished") throw new GameError("The game is finished.");
  const amount = r2(monthlyAmount);
  if (amount < 0) throw new GameError("Enter zero or more.");
  state.auto_save = amount;
  return { auto_save: amount };
}
export function incomeSummary(state) {
  const h = state.income_history || [];
  if (!h.length) return null;
  const average = h.reduce((a, b) => a + b, 0) / h.length;
  const lowest = [...h].sort((a, b) => a - b).slice(0, 3);
  return {
    average: r2(average), lowest: r2(Math.min(...h)), highest: r2(Math.max(...h)),
    suggested_budget: r2(lowest.reduce((a, b) => a + b, 0) / lowest.length),
    thin_months: h.filter((x) => x < 0.8 * average).length,
  };
}
function monthFactors(rng, profile, year) {
  const vol = profile.volatility;
  const factors = Array.from({ length: 12 }, () => (vol ? clamp(rng.gauss(1.0, vol), 0.35, 1.6) : 1.0));
  let dry = false;
  if (year >= profile.dry_spell_from && rng.random() < profile.dry_spell_chance) {
    dry = true;
    const start = rng.randint(0, 8);
    const length = rng.randint(2, 4);
    const [low, high] = profile.dry_spell_factor;
    for (let m = start; m < Math.min(12, start + length); m += 1) factors[m] = rng.uniform(low, high);
  }
  return { factors, dry };
}

// Starts a new year's decision phase: year +1, inflation, income growth, yearly flags cleared.
// (In game_engine.py this happens at the top of begin_year; the UI splits it out so players can
// use the Store, Bank and event cards during the year, which deposit()/apply_choice() require.)
export function openYear(state) {
  requirePhase(state, "ready", "report");
  if (state.year >= MAX_YEAR) throw new GameError("The game is finished.");
  snapshot(state);
  state.year += 1;
  const profile = PROFILES[state.income_type] || PROFILES[DEFAULT_PROFILE];
  if (state.year > 1) {
    state.price_index = Math.round(state.price_index * (1 + INFLATION_PCT / 100) * 10000) / 10000;
    state.base_income = r2(state.base_income * (1 + profile.growth_pct / 100));
  }
  state.flags = state.flags.filter((f) => !YEARLY_FLAGS.has(f));
  state.log = emptyLog();
  state.year_events = [];
  state.year_gap_borrowed = 0;
  state.phase = "year";
  state.log_year = state.year;
  refreshUnlocks(state);
  return publicState(state);
}

// The 12 months of the year (income, auto-save, bills, essentials, gaps). Same maths as begin_year.
export function simulateMonths(state) {
  requirePhase(state, "year");
  const { year } = state;
  const profile = PROFILES[state.income_type] || PROFILES[DEFAULT_PROFILE];
  if (state.log_year !== year) {
    // Year 1 starts straight after the tutorial, so the log still holds Month 1 spending: take it out.
    Object.entries(state.tutorial_log || {}).forEach(([key, value]) => { state.log[key] = r2(Math.max(0, (state.log[key] || 0) - value)); });
    state.log_year = year;
  }
  const rng = seededRng(`${state.seed}:${year}:income`);
  const { factors, dry } = monthFactors(rng, profile, year);
  if (dry) { if (!state.flags.includes("dry_spell_this_year")) state.flags.push("dry_spell_this_year"); state.happiness = clamp(state.happiness - 5); }
  const bills = r2(FIXED_BILLS * state.price_index);
  const essentials = r2(ESSENTIALS * state.price_index);
  const months = [];
  const incomes = [];
  factors.forEach((factor, index) => {
    const income = r2(state.base_income * factor);
    incomes.push(income);
    state.wallet = r2(state.wallet + income);
    state.log.income = r2(state.log.income + income);
    const saved = r2(Math.min(state.auto_save, Math.max(0, state.wallet - bills - essentials)));
    if (saved > 0) { state.wallet = r2(state.wallet - saved); addToSavings(state, saved); }
    const a = pay(state, bills, "bills", { stress: false, source: "shortfall" });
    const b = pay(state, essentials, "essentials", { stress: false, source: "shortfall" });
    const fromSavings = r2(a.savings + b.savings);
    const borrowed = r2(a.borrowed + b.borrowed);
    if (borrowed) { state.year_gap_borrowed = r2(state.year_gap_borrowed + borrowed); state.happiness = clamp(state.happiness - 3); }
    months.push({ month: index + 1, income, saved, from_savings: fromSavings, borrowed });
  });
  state.income_history = incomes;
  state.happiness = clamp(state.happiness + HAPPINESS_DRIFT);
  return {
    year, stage: getStage(year), months, income_by_month: incomes, income_summary: incomeSummary(state),
    dry_spell: dry, borrowed_for_gaps: state.year_gap_borrowed, wallet: state.wallet, happiness: state.happiness, unlocked: state.unlocked,
  };
}

export function previewDeposit(productId, amount, years) {
  const p = PRODUCTS[productId];
  const interest = calculateCompoundInterest(amount, p.rate, years);
  const value = amount + interest;
  return {
    product: p.name, expected_value: r2(value), expected_interest: interest,
    buying_power_today: calculateInflationAdjustedValue(value, INFLATION_PCT, years),
    risk: p.risk, lock: p.lock, teaches: p.teaches, disclaimer: "Educational only. Simulations are assumptions, not promises.",
  };
}
export function deposit(state, productId, amount, termYears = null) {
  requirePhase(state, "year");
  if (!PRODUCTS[productId] || !state.unlocked.includes(productId)) throw new GameError("That product is not unlocked yet.");
  const value = r2(amount);
  if (!(value > 0)) throw new GameError("Enter an amount above zero.");
  if (value > state.wallet) throw new GameError("Not enough cash in your wallet.");
  const p = PRODUCTS[productId];
  let term = null;
  if (p.kind === "fixed") {
    term = termYears || p.min_term;
    if (!(p.min_term <= term && term <= p.max_term)) throw new GameError(`Choose a term between ${p.min_term} and ${p.max_term} years.`);
  }
  state.wallet = r2(state.wallet - value);
  if (p.kind === "savings") addToSavings(state, value);
  else newHolding(state, productId, value, term);
  return { wallet: state.wallet, net_worth: netWorth(state) };
}
export function withdraw(state, holdingId, amount = null) {
  requirePhase(state, "year");
  const h = state.holdings.find((x) => x.id === holdingId);
  if (!h) throw new GameError("Holding not found.");
  const p = PRODUCTS[h.product];
  if (p.kind === "fixed") {
    if (p.break_penalty_pct == null) throw new GameError(`${p.name} is locked until it matures.`);
    const payout = r2(h.principal * (1 - p.break_penalty_pct / 100));
    const lost = r2(h.amount - payout);
    state.holdings = state.holdings.filter((x) => x !== h);
    state.wallet = r2(state.wallet + payout);
    return { payout, lost_to_early_break: lost, wallet: state.wallet };
  }
  const take = amount == null ? h.amount : Math.min(r2(amount), h.amount);
  const share = h.amount ? take / h.amount : 0;
  h.principal = r2(h.principal * (1 - share));
  h.amount = r2(h.amount - take);
  state.wallet = r2(state.wallet + take);
  if (h.amount <= 0.01 && h.product !== "savings_account") state.holdings = state.holdings.filter((x) => x !== h);
  return { payout: take, lost_to_early_break: 0, wallet: state.wallet };
}
export function insurancePremium(state) { return r2(INSURANCE_PREMIUM * state.price_index); }
export function buyInsurance(state) {
  requirePhase(state, "year");
  if (state.year < 1) throw new GameError("Insurance unlocks in Year 1.");
  if (state.flags.includes("health_insurance")) throw new GameError("You already have insurance this year.");
  const premium = insurancePremium(state);
  if (state.wallet < premium) throw new GameError("Not enough cash for the premium.");
  pay(state, premium, "premiums", { allowBorrow: false });
  state.flags.push("health_insurance");
  return { premium, wallet: state.wallet };
}

// ---- events ----
// Same rules as draw_event in game_engine.py. Each year has two cards: one "regular" (family, household,
// opportunity) and one "emergency" (forced bill or emergency-category choice card). kind = null keeps the
// original single-card rule. Seeded by (seed, year, kind), so a rewind brings back the same card.
export const EVENT_KINDS = ["regular", "emergency"];
export const isEmergency = (event) => Boolean(event) && (event.type === "emergency" || event.category === "emergency");
export function yearHad(state, events = EVENTS, kind = "regular") {
  const byId = Object.fromEntries(events.map((e) => [e.id, e]));
  return (state.year_events || []).some((record) => {
    const emergency = record.type === "emergency" || record.category === "emergency" || isEmergency(byId[record.id]);
    return emergency === (kind === "emergency");
  });
}
export function drawEvent(state, events = EVENTS, kind = null) {
  requirePhase(state, "year");
  if (kind == null) { if (state.year_events.length) return null; }
  else if (!EVENT_KINDS.includes(kind)) throw new GameError("Unknown event kind.");
  else if (yearHad(state, events, kind)) return null;
  const { year } = state;
  const deck = kind ? events.filter((e) => isEmergency(e) === (kind === "emergency")) : events;
  const inYears = deck.filter((e) => (e.min_year ?? 1) <= year && year <= (e.max_year ?? MAX_YEAR));
  let pool = inYears.filter((e) => e.repeatable || !state.seen_events.includes(e.id));
  if (!pool.length && kind === "emergency") {
    const recent = new Set(state.seen_events.slice(-5));
    pool = inYears.filter((e) => !recent.has(e.id));
    if (!pool.length) pool = inYears;
  }
  const fundCost = (FIXED_BILLS + ESSENTIALS) * state.price_index;
  const savings = savingsBalance(state);
  pool = pool.filter((e) => {
    const c = e.condition || {};
    if (c.requires_flag && !state.flags.includes(c.requires_flag)) return false;
    if (c.after_month && year < c.after_month) return false;
    if (c.emergency_fund_below_months && savings >= fundCost * c.emergency_fund_below_months) return false;
    if (c.emergency_fund_at_least_months && savings < fundCost * c.emergency_fund_at_least_months) return false;
    return true;
  });
  if (!pool.length) return null;
  const rng = seededRng(`${state.seed}:${year}:${kind === "emergency" ? "emergency" : "event"}`);
  return rng.choice(pool, pool.map((e) => e.weight ?? 1));
}
function applyMarketShock(state, pct) {
  state.holdings.forEach((h) => { if (PRODUCTS[h.product].kind === "market") h.amount = r2(h.amount * (1 + pct / 100)); });
  ["crash_this_year", "market_recovery"].forEach((f) => { if (!state.flags.includes(f)) state.flags.push(f); });
}
function sellAllMarket(state) {
  let total = 0;
  state.holdings = state.holdings.filter((h) => { if (PRODUCTS[h.product].kind === "market") { total += h.amount; return false; } return true; });
  state.wallet = r2(state.wallet + total);
  return r2(total);
}
export function applyChoice(state, event, choiceIndex) {
  requirePhase(state, "year");
  const choices = event.choices || [];
  if (!(choiceIndex >= 0 && choiceIndex < choices.length)) throw new GameError("Invalid choice.");
  const choice = choices[choiceIndex];
  if (choice.requires_flag && !state.flags.includes(choice.requires_flag)) throw new GameError("You can't pick that option right now.");
  snapshot(state);
  const scale = state.price_index;
  const effects = choice.effects || {};
  const incomeBefore = state.log.income;
  const eventsBefore = state.log.events;
  if ("market_shock" in effects) applyMarketShock(state, effects.market_shock);
  if (effects.sell_market) sellAllMarket(state);
  let walletDelta = (effects.wallet || 0) * scale;
  if (event.category === "emergency" && state.flags.includes("health_insurance")) walletDelta *= 0.15;
  if (walletDelta < 0) pay(state, -walletDelta, "events", { savingsFirst: event.category === "emergency" });
  else if (walletDelta > 0) { state.wallet = r2(state.wallet + walletDelta); state.log.income = r2(state.log.income + walletDelta); }
  const savingsDelta = (effects.savings || 0) * scale;
  if (savingsDelta < 0) pay(state, -savingsDelta, "events", { savingsFirst: true });
  else if (savingsDelta > 0) addToSavings(state, savingsDelta);
  if ("income_pct" in effects) state.base_income = r2(state.base_income * (1 + effects.income_pct / 100));
  if (PROFILES[effects.income_type]) state.income_type = effects.income_type;
  state.happiness = clamp(state.happiness + (effects.happiness || 0));
  state.credit_score = clamp(state.credit_score + (effects.credit_score || 0), 300, 900);
  (choice.set_flags || []).forEach((f) => { if (!state.flags.includes(f)) state.flags.push(f); });
  state.flags = state.flags.filter((f) => !(choice.clear_flags || []).includes(f));
  const money = r2((state.log.income - incomeBefore) - (state.log.events - eventsBefore));
  state.seen_events.push(event.id);
  state.last_event_category = event.category || event.type;
  state.year_events.push({ id: event.id, choice: choice.label, money, category: event.category });
  state.pending_event = null;
  return { outcome: choice.outcome || "", unlocks_reel: event.unlocks_reel, state: publicState(state) };
}
export function resolveEmergency(state, event) {
  requirePhase(state, "year");
  snapshot(state);
  const gross = r2(event.cost * state.price_index);
  const cover = Math.max(0, ...Object.entries(event.covered_by || {}).filter(([flag]) => state.flags.includes(flag)).map(([, frac]) => frac));
  const net = r2(gross * (1 - cover));
  const paid = pay(state, net, "events", { savingsFirst: true });
  state.happiness = clamp(state.happiness - 4 - (paid.borrowed ? 8 : 0));
  state.seen_events.push(event.id);
  const record = { id: event.id, type: "emergency", cost_without_cover: gross, cost_you_paid: net, from_savings: paid.savings, from_wallet: paid.wallet, borrowed: paid.borrowed };
  state.year_events.push(record);
  state.pending_event = null;
  return { ...record, unlocks_reel: event.unlocks_reel, state: publicState(state) };
}

// ---- Scam or Not ----
export function answerScam(state, scam, saysScam) {
  const stats = state.scam_stats;
  stats.seen += 1;
  const correct = Boolean(saysScam) === Boolean(scam.is_scam);
  let loss = 0;
  if (correct) { stats.correct += 1; stats.streak += 1; state.happiness = clamp(state.happiness + 2); }
  else {
    stats.streak = 0;
    if (scam.is_scam) {
      loss = r2((scam.loss || 0) * state.price_index);
      if (loss) pay(state, Math.min(loss, liquid(state)), "events", { allowBorrow: false });
      state.happiness = clamp(state.happiness - 5);
    } else state.happiness = clamp(state.happiness - 2);
  }
  return { correct, is_scam: scam.is_scam, red_flags: scam.red_flags || [], explanation: scam.explanation || "", money_lost: loss, streak: stats.streak, scam_spotter_badge: stats.streak >= 3 };
}

// ---- year end ----
function annualReturn(state, product, rng) {
  if (product.kind !== "market") return product.rate;
  if (state.flags.includes("crash_this_year")) return 0;
  let r = clamp(rng.gauss(product.rate, product.volatility), -35, 45);
  if (state.flags.includes("market_recovery")) r += 10;
  return r;
}
function amortizeYear(balance, annualRate, emi) {
  const r = annualRate / 12 / 100;
  let paid = 0;
  for (let i = 0; i < 12; i += 1) {
    if (balance <= 0.5) break;
    balance *= 1 + r;
    const payment = Math.min(emi, balance);
    balance -= payment;
    paid += payment;
  }
  return [r2(Math.max(balance, 0)), r2(paid)];
}
function pickLesson(state) {
  const emergencies = state.year_events.filter((e) => e.type === "emergency");
  const gap = state.year_gap_borrowed > 0;
  const locked = state.holdings.some((h) => PRODUCTS[h.product].kind === "fixed");
  if (emergencies.some((e) => e.borrowed > 0)) return "emergency_fund";
  if (gap && locked) return "liquidity";
  if (gap || (state.flags.includes("dry_spell_this_year") && !state.flags.includes("has_emergency_fund"))) return "irregular_income";
  if (state.flags.includes("missed_emi")) return "credit_score";
  if (emergencies.length && !state.flags.includes("health_insurance")) return "insurance";
  if (state.log.income && state.log.wants / state.log.income > 0.15) return "needs_vs_wants";
  if (state.wallet > state.base_income * 3) return "inflation";
  return "compound_interest";
}
export function endYear(state) {
  requirePhase(state, "year");
  const { year, log } = state;
  const rng = seededRng(`${state.seed}:${year}:returns`);
  const maturities = [];
  [...state.holdings].forEach((h) => {
    const product = PRODUCTS[h.product];
    const rate = annualReturn(state, product, rng);
    const gain = r2((h.amount * rate) / 100);
    h.amount = r2(h.amount + gain);
    log.returns = r2(log.returns + gain);
    if (product.kind === "fixed" && year >= h.start_year + h.term_years - 1) {
      state.wallet = r2(state.wallet + h.amount);
      maturities.push({ product: product.name, amount: h.amount });
      state.holdings = state.holdings.filter((x) => x !== h);
    }
  });
  if (state.flags.includes("market_recovery") && !state.flags.includes("crash_this_year")) state.flags = state.flags.filter((f) => f !== "market_recovery");

  const hadLoans = state.loans.length > 0;
  let missed = false;
  [...state.loans].forEach((loan) => {
    const [newBalance, paid] = amortizeYear(loan.balance, loan.rate, loan.emi);
    if (liquid(state) >= paid) { pay(state, paid, "loan_payments", { allowBorrow: false }); loan.balance = newBalance; }
    else { missed = true; loan.balance = r2(loan.balance * (1 + loan.rate / 100)); }
    if (loan.balance <= 0.5) state.loans = state.loans.filter((x) => x !== loan);
  });
  if (!state.loans.length) state.flags = state.flags.filter((f) => f !== "has_loan");
  if (missed) {
    state.credit_score = clamp(state.credit_score - 40, 300, 900);
    state.happiness = clamp(state.happiness - 8);
    if (!state.flags.includes("missed_emi")) state.flags.push("missed_emi");
  } else state.credit_score = clamp(state.credit_score + (hadLoans ? 10 : 3), 300, 900);

  const threeMonths = 3 * (FIXED_BILLS + ESSENTIALS) * state.price_index;
  if (savingsBalance(state) >= threeMonths) { if (!state.flags.includes("has_emergency_fund")) state.flags.push("has_emergency_fund"); }
  else state.flags = state.flags.filter((f) => f !== "has_emergency_fund");

  const burnout = state.happiness < BURNOUT_BELOW;
  if (burnout) { pay(state, 3_000 * state.price_index, "wants"); state.happiness = clamp(state.happiness + 20); }

  const nw = netWorth(state);
  const previous = state.history.length ? state.history[state.history.length - 1].net_worth : null;
  const warnings = [];
  if (burnout) warnings.push("Burnout card: you were so low on happiness that you needed a costly treat.");
  if (state.happiness > HIGH_HAPPINESS && previous != null && nw < previous) warnings.push("Your happiness is high, but your net worth is falling. Watch your spending.");

  const expenses = Object.fromEntries(["bills", "essentials", "needs", "wants", "events", "premiums", "loan_payments"].map((k) => [k, log[k]]));
  const totalExpenses = r2(Object.values(expenses).reduce((a, b) => a + b, 0));
  const incomeTotal = r2(log.income + log.returns);
  const [lessonText, reel] = LESSONS[pickLesson(state)];
  const report = {
    year, stage: getStage(year), income: log.income, income_by_month: state.income_history, income_summary: incomeSummary(state),
    borrowed_for_gaps: state.year_gap_borrowed, investment_returns: log.returns, expenses, total_expenses: totalExpenses,
    surplus_or_deficit: r2(incomeTotal - totalExpenses), maturities, events: state.year_events, net_worth: nw,
    net_worth_in_year1_rupees: calculateInflationAdjustedValue(nw, INFLATION_PCT, year - 1), happiness: state.happiness,
    credit_score: state.credit_score, loans_outstanding: r2(state.loans.reduce((a, l) => a + l.balance, 0)),
    warnings, lesson: lessonText, suggested_reel: reel,
  };
  state.history.push({ year, net_worth: nw, happiness: state.happiness });
  state.phase = year >= MAX_YEAR ? "finished" : "report";
  if (state.phase === "finished") report.final = finalScore(state);
  return report;
}

// Same as POST /game/next-year: simulate the months, auto-resolve an emergency, close the year.
// Snapshot first, so REWIND goes back to the decisions before the year was simulated.
export function nextYear(state, events = EVENTS) {
  requirePhase(state, "year");
  snapshot(state);
  const beginSummary = simulateMonths(state);
  let emergency = null;
  {
    // Every year has an emergency: if the player hasn't had one, a forced bill is paid now (as in /game/next-year).
    const drawn = drawEvent(state, events, "emergency");
    if (drawn?.type === "emergency") {
      emergency = resolveEmergency(state, drawn);
      state.snapshots.pop(); // resolve_emergency's own snapshot sits mid-year; keep the pre-year one
    }
  }
  const report = endYear(state);
  return { begin_summary: beginSummary, year_end_report: report, emergency, state: publicState(state) };
}

export function finalScore(state) {
  const nw = netWorth(state);
  const nwScore = clamp((100 * nw) / NET_WORTH_TARGET);
  const { seen, correct } = state.scam_stats;
  return {
    net_worth: nw, happiness: state.happiness, composite: Math.round((0.6 * nwScore + 0.4 * state.happiness) * 10) / 10,
    scam_accuracy: seen ? Math.round((100 * correct) / seen) : null, rewinds_used: state.rewinds,
  };
}
