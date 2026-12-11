import EN from "./content/i18n/en.json";
import HI from "./content/i18n/hi.json";
import TE from "./content/i18n/te.json";
import REELS from "./content/reels.json";
import EVENTS from "./content/events.json";
import SCAMS from "./content/scams.json";

export const USE_MOCK = false;
export const REAL = Object.freeze({
  join: true,
  state: true,
  start: false,
  income: true,
  plan: false,
  monthEnd: true,
  rewind: true,
  events: true,
  scams: true,
  reels: true,
  quiz: false,
  i18n: true,
});

const localTranslations = { en: EN, hi: HI, te: TE };
let offlineForced = false;
let serverUnavailable = false;
let failureNotified = false;
let activeToken = null;
let onApiFailure = () => {};
const mockPlayers = new Map();
const mockEventDecks = new Map();
const mockScamDecks = new Map();
const mockDelay = (value) => new Promise((resolve) => setTimeout(() => resolve(value), 200));

function mockPlayer(playerId, initialState) {
  if (!mockPlayers.has(playerId)) {
    mockPlayers.set(playerId, {
      state: initialState || {
        month: 1, year: 1, income: 12000, savings: 0, debt: 0, net_worth: 0,
        happiness: 78, stress: 22, unlocked: ["home"], inbox_count: 1,
      },
      lastPlan: { needs: 0, wants: 0, savings: 0, invest: 0 },
      scamsSpotted: 0,
      months: 0,
      streak: 0,
    });
  } else if (initialState) {
    mockPlayers.get(playerId).state = initialState;
  }
  return mockPlayers.get(playerId);
}

function copyMockState(playerId) {
  return { ...mockPlayer(playerId).state };
}

function withoutHealth(raw = {}) {
  const { health, ...state } = raw;
  return state;
}

function mapState(raw = {}) {
  raw = withoutHealth(raw);
  const loans = Array.isArray(raw.loans) ? raw.loans : [];
  const debtFromLoans = loans.reduce((total, loan) => total + Number(loan?.balance || 0), 0);
  const happiness = Number(raw.happiness ?? 0);
  const latestIncome = Array.isArray(raw.income_history) ? raw.income_history.at(-1) : undefined;
  return {
    ...raw,
    month: Number(raw.month ?? 1),
    year: Number(raw.year) === 0 ? 1 : Number(raw.year ?? 1),
    income: Number(raw.income ?? raw.base_income ?? latestIncome ?? raw.log?.income ?? 0),
    savings: Number(raw.savings ?? raw.savings_balance ?? 0),
    debt: Number(raw.debt ?? raw.loans_outstanding ?? debtFromLoans),
    net_worth: Number(raw.net_worth ?? 0),
    happiness,
    stress: Number(raw.stress ?? Math.max(0, 100 - happiness)),
    unlocked: Array.isArray(raw.unlocked) ? raw.unlocked : [],
    inbox_count: Number(raw.inbox_count ?? (raw.pending_event ? 1 : 0)),
  };
}

async function request(path, { method = "GET", body } = {}) {
  if (isOfflineMode()) throw new Error("Offline mode: backend request skipped.");
  const response = await fetch(`/api${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(activeToken ? { "X-Token": activeToken } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const responseText = await response.text();
    let detail = responseText;
    try {
      const payload = JSON.parse(responseText);
      if (payload.detail) detail = payload.detail;
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
    const failure = new Error(`Request failed (${response.status})${detail ? `: ${detail}` : ""}`);
    failure.status = response.status;
    throw failure;
  }
  if (response.status === 204) return null;
  return response.json();
}

function shouldUseMock(name) {
  const browserOffline = typeof navigator !== "undefined" && navigator.onLine === false;
  return USE_MOCK || offlineForced || serverUnavailable || browserOffline || !REAL[name];
}

async function withFallback(name, realCall, mockCall) {
  if (shouldUseMock(name)) {
    if (!REAL[name] && !USE_MOCK) console.debug(`${name} route is not available; using local game data.`);
    return mockCall();
  }
  try {
    return await realCall();
  } catch (error) {
    const status = Number(error?.status || 0);
    if (status === 404 || status === 405) {
      console.debug(`${name} route is not available; using local game data.`);
      return mockCall();
    }
    if (error instanceof TypeError || status >= 500) {
      serverUnavailable = true;
      if (!failureNotified) {
        failureNotified = true;
        onApiFailure(error);
      }
      return mockCall();
    }
    throw error;
  }
}

export function setApiErrorHandler(handler) {
  onApiFailure = typeof handler === "function" ? handler : () => {};
}

export function setOfflineMode(value) {
  offlineForced = Boolean(value);
  if (!offlineForced) {
    serverUnavailable = false;
    failureNotified = false;
  }
}

export function setNetworkOnline(online) {
  if (online && !offlineForced) {
    serverUnavailable = false;
    failureNotified = false;
  }
}

export function setServerUnavailable() {
  serverUnavailable = true;
}

export function isOfflineMode() {
  return offlineForced || serverUnavailable || (typeof navigator !== "undefined" && navigator.onLine === false);
}

export function restoreSession(token, offline) {
  activeToken = token || null;
  offlineForced = Boolean(offline);
  serverUnavailable = false;
  failureNotified = false;
}

function shuffledCopy(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export async function joinGame({ nickname, language = "EN", persona = "gig" }) {
  return withFallback("join", async () => {
    const response = await request("/auth/join", {
      method: "POST",
      body: { nickname: nickname.trim(), language: language.toLowerCase(), persona },
    });
    activeToken = response.token;
    const state = mapState(response.state);
    mockPlayer(response.player_id, state);
    return {
      player_id: response.player_id,
      game_id: response.game_id,
      token: response.token,
      nickname: response.nickname || nickname,
      language: response.language || language,
      persona,
      state,
    };
  }, async () => {
    const player_id = `mock-player-${Date.now()}`;
    const state = copyMockState(player_id);
    const token = `mock-token-${player_id}`;
    activeToken = token;
    return mockDelay({ player_id, token, nickname, language, persona, state });
  });
}

export async function getGameState(player_id) {
  return withFallback("state", async () => {
    const state = mapState(await request("/game/state"));
    mockPlayer(player_id, state);
    return state;
  }, async () => mockDelay(copyMockState(player_id)));
}

export async function startGame({ player_id }) {
  return withFallback("start", async () => mapState(await request("/game/start", { method: "POST", body: { player_id } })), async () => {
    const player = mockPlayer(player_id);
    player.state.unlocked = [...new Set([...player.state.unlocked, "map"])];
    return mockDelay(copyMockState(player_id));
  });
}

export async function getIncome({ player_id }) {
  return withFallback("income", async () => {
    const state = await getGameState(player_id);
    return { month: state.month, income: state.income, type: state.income_type === "salaried" ? "fixed" : "irregular" };
  }, async () => {
    const state = copyMockState(player_id);
    return mockDelay({ month: state.month, income: state.income, type: state.month % 2 === 0 ? "irregular" : "fixed" });
  });
}

export async function submitPlan({ player_id, needs = 0, wants = 0, savings = 0, invest = 0 }) {
  return withFallback("plan", async () => {
    const response = await request("/game/plan", { method: "POST", body: { player_id, needs, wants, savings, invest } });
    return { ...response, state: mapState(response.state || {}) };
  }, async () => {
    const player = mockPlayer(player_id);
    player.lastPlan = { needs, wants, savings, invest };
    const surplus = Math.max(0, player.state.income - needs - wants - savings - invest);
    return mockDelay({ surplus, state: copyMockState(player_id) });
  });
}

export async function endMonth({ player_id }) {
  return withFallback("monthEnd", async () => {
    const response = await request("/game/next-year", { method: "POST" });
    const state = mapState(response.state || {});
    mockPlayer(player_id, state);
    return { report: response.year_end_report || response.report || {}, state };
  }, async () => {
    const player = mockPlayer(player_id);
    const state = player.state;
    const plan = player.lastPlan;
    const expenses = plan.needs + plan.wants;
    const surplus = Math.max(0, state.income - expenses - plan.savings - plan.invest);
    const interest = Math.round(state.savings * 0.01);
    state.savings += plan.savings + interest;
    state.net_worth = state.savings - state.debt;
    state.happiness = Math.max(0, Math.min(100, state.happiness + (plan.wants ? 2 : -1)));
    state.stress = Math.max(0, Math.min(100, state.stress + (surplus === 0 ? 5 : -3)));
    player.months += 1;
    const month = state.month;
    const report = {
      month, income: state.income, expenses, surplus, net_worth: state.net_worth, happiness: state.happiness,
      breakdown: { needs: plan.needs, wants: plan.wants, savings: plan.savings, invest: plan.invest, interest },
      lesson: "A little saving every month can grow into a big safety net.",
    };
    state.month += 1;
    if (state.month > 12) { state.month = 1; state.year += 1; }
    return mockDelay({ report, state: copyMockState(player_id) });
  });
}

export async function rewindGame({ player_id, months = 1 }) {
  return withFallback("rewind", async () => {
    const response = await request("/game/rewind", { method: "POST" });
    const state = mapState(response.state || {});
    mockPlayer(player_id, state);
    return state;
  }, async () => {
    const state = mockPlayer(player_id).state;
    state.month = Math.max(1, state.month - Math.max(1, Number(months) || 1));
    return mockDelay(copyMockState(player_id));
  });
}

export async function getNextEvent({ player_id, lang }) {
  return withFallback("events", async () => {
    const response = await request("/events/next");
    const event = response?.event;
    if (!event) return null;
    return {
      ...event,
      event_id: event.event_id || event.id,
      title: event.title || event.id || "A new event",
      choices: (event.choices || []).map((choice, index) => ({
        ...choice,
        id: choice.id ?? String(index),
        cost: choice.cost ?? Math.max(0, -Number(choice.effects?.wallet || 0)),
        happiness: choice.happiness ?? Number(choice.effects?.happiness || 0),
      })),
    };
  }, async () => {
    const deck = mockEventDecks.get(player_id) || shuffledCopy(EVENTS);
    const event = deck.shift() || null;
    mockEventDecks.set(player_id, deck);
    if (!event) return mockDelay(null);
    mockPlayer(player_id).state.inbox_count += 1;
    return mockDelay({
      ...event,
      event_id: event.id,
      choices: (event.choices || []).map((choice, index) => ({
        ...choice,
        id: String(index),
        cost: choice.cost ?? Math.max(0, -Number(choice.effects?.wallet || 0)),
        happiness: choice.happiness ?? Number(choice.effects?.happiness || 0),
      })),
    });
  });
}

export async function chooseEvent({ event_id, player_id, choice_id }) {
  return withFallback("events", async () => {
    const event = await request("/events/next");
    const choices = event?.event?.choices || [];
    const choiceIndex = Math.max(0, choices.findIndex((choice, index) =>
      String(choice.id ?? index) === String(choice_id) || index === Number(choice_id)));
    const response = await request("/events/choose", { method: "POST", body: { choice_index: choiceIndex } });
    const state = mapState(await request("/game/state"));
    mockPlayer(player_id, state);
    return { ...response, outcome_text: response.outcome || response.outcome_text || "", state };
  }, async () => {
    const player = mockPlayer(player_id);
    player.state.inbox_count = Math.max(0, player.state.inbox_count - 1);
    const helped = choice_id === "help";
    player.state.happiness = Math.min(100, player.state.happiness + (helped ? 8 : 4));
    return mockDelay({
      outcome_text: helped ? "Your kindness made their day!" : "A good plan is a gift too!",
      event_id,
      state: copyMockState(player_id),
    });
  });
}

export async function getNextScam({ player_id, lang }) {
  return withFallback("scams", async () => {
    const scam = await request("/scams/next");
    return {
      ...scam,
      scam_id: scam?.scam_id || scam?.id || "",
      channel: String(scam?.channel || "sms").toLowerCase(),
      red_flags: Array.isArray(scam?.red_flags) ? scam.red_flags : [],
      sender: scam?.sender || "Unknown sender",
      hint: scam?.explanation || "",
    };
  }, async () => {
    const deck = mockScamDecks.get(player_id) || shuffledCopy(SCAMS);
    const scam = deck.shift() || null;
    mockScamDecks.set(player_id, deck);
    if (!scam) return mockDelay(null);
    return mockDelay({
      ...scam, scam_id: scam.id, channel: String(scam.channel || "sms").toLowerCase(),
      red_flags: scam.red_flags || [], sender: scam.sender || "Unknown sender", hint: scam.explanation || "",
    });
  });
}

export async function respondToScam({ scam_id, player_id, action, says_scam }) {
  return withFallback("scams", async () => {
    const response = await request("/scams/answer", {
      method: "POST",
      body: { scam_id, says_scam: says_scam ?? !["act"].includes(action) },
    });
    const state = mapState(await request("/game/state"));
    mockPlayer(player_id, state);
    return {
      ...response,
      result: response.correct ? "safe" : "scammed",
      is_scam: response.is_scam ?? true,
      red_flags: response.red_flags || [],
      hint: response.explanation || response.hint || "",
      state,
    };
  }, async () => {
    const player = mockPlayer(player_id);
    const scam = SCAMS.find((item) => item.id === scam_id) || SCAMS[0];
    const saysScam = says_scam ?? !["act"].includes(action);
    const correct = Boolean(scam.is_scam) === Boolean(saysScam);
    if (correct && scam.is_scam) player.scamsSpotted += 1;
    else if (scam.is_scam) {
      player.state.savings = Math.max(0, player.state.savings - Number(scam.loss || 100));
      player.state.net_worth = player.state.savings - player.state.debt;
    }
    return mockDelay({
      result: correct ? "safe" : "scammed",
      correct,
      is_scam: Boolean(scam.is_scam),
      red_flags: scam.red_flags || [],
      hint: scam.explanation || scam.lesson || "",
      state: copyMockState(player_id),
    });
  });
}

export async function getReels({ lang, topic }) {
  return withFallback("reels", async () => {
    const backendReels = await request("/content/reels");
    const byId = new Map((Array.isArray(backendReels) ? backendReels : []).map((reel) => [reel.id, reel]));
    const merged = REELS.map((reel) => ({ ...(byId.get(reel.id) || {}), ...reel }));
    return topic ? merged.filter((reel) => reel.topic === topic) : merged;
  }, async () => {
    const filtered = topic ? REELS.filter((reel) => reel.topic === topic) : REELS;
    return mockDelay(filtered);
  });
}

export async function submitReelQuiz({ id, player_id, answer }) {
  return withFallback("quiz", async () => {
    const response = await request(`/content/reels/${encodeURIComponent(id)}/quiz`, {
      method: "POST", body: { player_id, answer },
    });
    return response;
  }, async () => {
    const player = mockPlayer(player_id || "guest");
    const reel = REELS.find((item) => item.id === id);
    const correct = Number(answer) === Number(reel?.quiz?.answer ?? -1);
    player.streak = correct ? player.streak + 1 : 0;
    return mockDelay({ correct, streak: player.streak });
  });
}

export async function getI18n(lang) {
  const language = String(lang || "en").toLowerCase();
  return withFallback("i18n", async () => ({
    ...(await request(`/content/i18n/${encodeURIComponent(language)}`)),
    ...(localTranslations[language] || EN),
  }), async () => mockDelay(localTranslations[language] || EN));
}

export const hasSession = () => Boolean(activeToken);
export const fetchServerState = async () => withoutHealth(await request("/game/state"));
export const storeBuy = (item_id) => request("/game/store/buy", { method: "POST", body: { item_id } });
export const finishTutorial = () => request("/game/tutorial/finish", { method: "POST" });
export const runNextYear = () => request("/game/next-year", { method: "POST" });
export const depositTo = ({ product_id, amount, term_years }) =>
  request("/game/deposit", { method: "POST", body: { product_id, amount, ...(term_years ? { term_years } : {}) } });
export const withdrawFrom = ({ holding_id, amount }) =>
  request("/game/withdraw", { method: "POST", body: { holding_id, ...(amount != null ? { amount } : {}) } });
export const rewindDecision = () => request("/game/rewind", { method: "POST" });
export const nextEventCard = (kind) => request(`/events/next${kind ? `?kind=${encodeURIComponent(kind)}` : ""}`);
export const chooseEventCard = (choice_index) => request("/events/choose", { method: "POST", body: { choice_index } });
export const answerScamCard = ({ scam_id, says_scam }) =>
  request("/scams/answer", { method: "POST", body: { scam_id, says_scam } });
export const watchReelEarly = (reel_id) =>
  request("/game/reel/watch", { method: "POST", body: { reel_id } });
export const fetchReels = () => getReels({});

// Year loop routes (start-year, auto-save, insurance, emergency payment).
export const startYear = () => request("/game/start-year", { method: "POST" });
export const saveAutoSave = (monthly_amount) =>
  request("/game/auto-save", { method: "POST", body: { monthly_amount: Number(monthly_amount) || 0 } });
export const buyInsuranceCover = () => request("/game/insurance", { method: "POST" });
export const payEmergencyCard = () => request("/events/emergency", { method: "POST" });
