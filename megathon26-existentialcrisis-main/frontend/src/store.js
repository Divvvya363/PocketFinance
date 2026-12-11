import { create } from "zustand";
import { persist } from "zustand/middleware";
import * as api from "./api.js";
import * as E from "./engine/gameEngine.js";
import story from "./content/story.json";
import EN from "./content/i18n/en.json";
import HI from "./content/i18n/hi.json";
import TE from "./content/i18n/te.json";

// The store is the single source of truth. `gs` mirrors the backend engine state.
// Every game step is checked with the JS engine mirror first; while `mode` is "online" the real
// API runs it and the backend's state is adopted. If the backend refuses a step its own rules
// allow (or has no route for it), the game continues offline with the same rules.

let uid = 1;
let eventInFlight = null;
const reelUnlocksInFlight = new Set();
const deep = (x) => JSON.parse(JSON.stringify(x));
const num = (value, fallback = 0) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
const errorText = (error) => String(error?.message || error || "Unknown error").replace(/^Request failed \(\d+\):\s*/, "");

export const STAGE_NAMES = E.STAGES;
export const MAX_YEAR = E.MAX_YEAR;
const BUNDLED_TRANSLATIONS = { en: EN, hi: HI, te: TE };
export const view = (gs) => (gs ? E.publicState(gs) : null);
export const invested = (v) => (v?.holdings || []).filter((h) => h.product !== "savings_account").reduce((a, h) => a + num(h.amount), 0);
export const debtTotal = (v) => (v?.loans || []).reduce((a, l) => a + num(l.balance), 0);
export const productInfo = (id) => E.PRODUCTS[id] || null;
export const speakerFor = (key) => {
  const characters = story.characters || {};
  const who = Object.keys(characters).find((name) => characters[name]?.lines?.[key]);
  return who ? { who, name: characters[who].name, lines: characters[who].lines[key].slice(0, 2) } : null;
};

// Picks this year's scam card: same seed + year gives the same card (survives rewinds).
function scamForYear(gs, seen = []) {
  const pool = E.SCAMS.filter((scam) =>
    (scam.min_year ?? 1) <= gs.year && gs.year <= (scam.max_year ?? E.MAX_YEAR) && !seen.includes(scam.id));
  if (!pool.length) return null;
  return E.seededRng(`${gs.seed}:${gs.year}:scam`).choice(pool, pool.map(() => 1));
}

const newUi = (persona = "gig", goal = 48_000, target = null) => ({
  persona, goal, planned: false, tutorialResult: null, beginSummary: null, lastReport: null, emergency: null,
  scamDone: {}, scamsSeen: [], modal: null, closingYear: false, miniPlayed: {}, celebrated: false,
  insurance: false, insuranceUnlocked: false, insurancePremium: E.INSURANCE_PREMIUM, visitsLeft: 4, plan: {}, target,
  bubbles: [], seenUnlocks: [], finaleScamIndex: 0, finaleScamsCorrect: 0, finaleScamsSpotted: 0, finalQuizComplete: false,
});

// Keeps fields the backend doesn't send (seed, tutorial bookkeeping, auto-save) when adopting its state.
function adopt(serverView, prev) {
  const next = E.fromPublicState(serverView, { seed: prev?.seed, snapshots: prev?.snapshots || [] });
  if (prev?.tutorial_log && !next.tutorial_log) next.tutorial_log = prev.tutorial_log;
  if (prev?.log_year && next.year === prev.year) next.log_year = prev.log_year;
  if (prev?.auto_save && !next.auto_save) next.auto_save = prev.auto_save;
  ["event_deck", "event_cycle", "last_event_category"].forEach((key) => {
    if (prev?.[key] !== undefined) next[key] = deep(prev[key]);
  });
  return next;
}

// local: runs on a copy of gs (throws GameError for invalid moves). server: the matching API call.
const OPS = {
  buy: { label: "Store purchase", local: (s, id) => E.buy(s, id), server: (id) => api.storeBuy(id) },
  finishTutorial: {
    label: "Finish Month 1", local: (s) => E.finishMonthOne(s), server: (answer) => api.finishTutorial(answer),
    fromServer: (res, local) => res?.result || res || local,
  },
  autoSave: { label: "Auto-save", local: (s, amount) => E.setAutoSave(s, amount), server: (amount) => api.saveAutoSave(amount) },
  deposit: { label: "Bank deposit", local: (s, a) => E.deposit(s, a.product_id, a.amount, a.term_years), server: (a) => api.depositTo(a) },
  withdraw: { label: "Bank withdrawal", local: (s, a) => E.withdraw(s, a.holding_id, a.amount), server: (a) => api.withdrawFrom(a) },
  insurance: { label: "Health insurance", local: (s) => E.buyInsurance(s), server: () => api.buyInsuranceCover() },
  drawEvent: {
    label: "Event card", local: (s, kind) => { const ev = s.pending_event || E.drawEvent(s, E.EVENTS, kind); s.pending_event = ev || null; return ev; },
    server: (kind) => api.nextEventCard(kind), fromServer: (res) => res?.event || null,
  },
  choose: { label: "Event choice", local: (s, i) => E.applyChoice(s, s.pending_event, i), server: (i) => api.chooseEventCard(i) },
  emergency: { label: "Emergency payment", local: (s) => E.resolveEmergency(s, s.pending_event), server: () => api.payEmergencyCard() },
  scam: {
    label: "Scam answer", local: (s, a) => E.answerScam(s, E.SCAMS.find((x) => x.id === a.scam_id), a.says_scam),
    server: (a) => api.answerScamCard(a),
  },
  nextYear: { label: "Next year", local: (s) => E.nextYear(s), server: () => api.runNextYear() },
  openYear: { label: "Start next year", local: (s) => E.openYear(s), server: () => api.startYear() },
  rewind: { label: "Rewind", local: (s) => E.rewind(s), server: () => api.rewindDecision(), serverFirst: true },
};

export const useGameStore = create(persist((set, get) => ({
  player: null,
  token: null,
  state: null,
  language: "EN",
  translations: EN,
  currentEvent: null,
  currentScam: null,
  report: null,
  streak: 0,
  error: null,
  toasts: [],
  floats: [],
  gs: null,
  mode: "online",
  offlineForced: false,
  localGame: false,
  offlineReason: null,
  runHistory: [],
  preQuizScore: null,
  postQuizScore: null,
  busy: false,
  ui: newUi(),

  join: async (details) => {
    const player = await api.joinGame(details);
    set({ player, token: player.token, language: player.language || "EN", error: null });
    await get().loadLanguage(player.language || "EN");
    return player;
  },
  loadState: async () => {
    const { player } = get();
    if (!player) throw new Error("Join a game before loading game state.");
    const state = await api.getGameState(player.player_id);
    set({ state, error: null });
    return state;
  },
  start: async () => {
    const { player } = get();
    if (!player) throw new Error("Join a game before starting.");
    const state = await api.startGame({ player_id: player.player_id });
    set({ state, error: null });
    return state;
  },
  fetchIncome: async () => {
    const { player, state, gs, mode } = get();
    const income = mode === "offline" || !player
      ? { month: gs?.year || 1, income: Number(gs?.base_income) || E.START_INCOME, type: ["salaried", "steady_low", "steady_comfortable"].includes(gs?.income_type) ? "fixed" : "irregular" }
      : await api.getIncome({ player_id: player.player_id });
    set({ state: { ...(state || {}), income: income.income }, error: null });
    get().setUi({ lastPayday: income });
    return income;
  },
  plan: async (values) => {
    const { player } = get();
    if (!player) throw new Error("Join a game before making a plan.");
    const result = await api.submitPlan({ player_id: player.player_id, ...values });
    set({ state: result.state, error: null });
    return result;
  },
  finishMonth: async () => {
    const { player } = get();
    if (!player) throw new Error("Join a game before ending the month.");
    const result = await api.endMonth({ player_id: player.player_id });
    set({ report: result.report, state: result.state, error: null });
    return result;
  },
  rewind: async (months) => {
    const { player } = get();
    if (!player) throw new Error("Join a game before rewinding.");
    const state = await api.rewindGame({ player_id: player.player_id, months });
    set({ state, error: null });
    return state;
  },
  loadEvent: async () => {
    const { player, language } = get();
    if (!player) throw new Error("Join a game before loading events.");
    const currentEvent = await api.getNextEvent({ player_id: player.player_id, lang: language });
    set({ currentEvent, error: null });
    return currentEvent;
  },
  chooseEvent: async (choice_id) => {
    const { player, currentEvent } = get();
    if (!player || !currentEvent) throw new Error("There is no event to choose.");
    const result = await api.chooseEvent({
      event_id: currentEvent.event_id,
      player_id: player.player_id,
      choice_id,
    });
    set({ currentEvent: null, state: result.state, error: null });
    return result;
  },
  loadScam: async () => {
    const { player, language } = get();
    if (!player) throw new Error("Join a game before loading scam events.");
    const currentScam = await api.getNextScam({ player_id: player.player_id, lang: language });
    set({ currentScam, error: null });
    return currentScam;
  },
  respondToScam: async (action) => {
    const { player, currentScam } = get();
    if (!player || !currentScam) throw new Error("There is no scam to respond to.");
    const result = await api.respondToScam({
      scam_id: currentScam.scam_id,
      player_id: player.player_id,
      action,
    });
    set({ currentScam: null, state: result.state, error: null });
    return result;
  },
  loadReels: async (topic = "") => {
    const { language } = get();
    return api.getReels({ lang: language, topic });
  },
  answerReel: async ({ id, answer }) => {
    const { player } = get();
    const result = await api.submitReelQuiz({ id, player_id: player?.player_id, answer });
    set({ streak: result.streak, error: null });
    const ui = get().ui;
    const attempts = { ...(ui.reelQuizAttempts || {}) };
    const current = attempts[id] || { tries: 0, wrong: 0 };
    attempts[id] = { tries: current.tries + 1, wrong: current.wrong + (result.correct ? 0 : 1) };
    get().setUi({ reelQuizAttempts: attempts, reelsWatched: [...new Set([...(ui.reelsWatched || []), id])] });
    if (result.correct) await get().unlockViaReel(id);
    return result;
  },
  toggleReel: (id, collection) => {
    if (!["likedReels", "savedReels"].includes(collection)) return;
    const current = get().ui[collection] || [];
    get().setUi({ [collection]: current.includes(id) ? current.filter((item) => item !== id) : [...current, id] });
  },
  loadLanguage: async (language) => {
    const translations = await api.getI18n(language.toLowerCase());
    set({ language, translations, error: null });
    return translations;
  },
  setError: (error) => {
    const message = error ? String(error.message || error) : null;
    set({ error: message });
    const status = Number(error?.status || error?.response?.status || 0);
    if (message && (error instanceof TypeError || status >= 500)) get().toast(t("The server is temporarily unavailable. Continuing offline."), "error");
  },
  toast: (text, kind = "info") => {
    const id = uid++;
    set((store) => ({ toasts: [...store.toasts, { id, text, kind }] }));
    window.setTimeout(() => set((store) => ({ toasts: store.toasts.filter((item) => item.id !== id) })), 5200);
  },
  dismissToast: (id) => set((store) => ({ toasts: store.toasts.filter((item) => item.id !== id) })),

  // "+₹500" / "-₹1,500" labels for wallet and savings.
  pushFloats: (before, after) => {
    const items = [
      ["wallet", num(after?.wallet) - num(before?.wallet)],
      ["savings", num(after?.savings) - num(before?.savings)],
    ].filter(([, delta]) => Math.abs(delta) >= 1).map(([target, delta]) => ({ id: uid++, target, delta: Math.round(delta) }));
    if (!items.length) return;
    set((store) => ({ floats: [...store.floats, ...items] }));
    window.setTimeout(() => set((store) => ({ floats: store.floats.filter((item) => !items.includes(item)) })), 1500);
  },
  meterSnapshot: () => {
    const { gs, ui } = get();
    return { wallet: num(gs?.wallet), savings: gs ? E.savingsBalance(gs) + invested(gs) : 0 };
  },
  commit: (patch) => {
    const before = get().meterSnapshot();
    set(patch);
    get().pushFloats(before, get().meterSnapshot());
    get().queueUnlockBubbles();
  },
  setUi: (patch) => get().commit({ ui: { ...get().ui, ...patch } }),

  // ---------------- engine steps ----------------
  goOffline: (reason, { announce = false } = {}) => {
    if (get().mode === "offline") return;
    api.setServerUnavailable?.();
    set({ mode: "offline", offlineReason: reason });
    console.debug(`Backend route unavailable for ${reason}; continuing locally.`);
    if (announce) get().toast(`${t("Continuing offline with the same rules")}: ${reason}`);
  },
  step: async (kind, ...args) => {
    const op = OPS[kind];
    const { gs, mode } = get();
    if (!op || !gs) return null;
    if (get().busy) return null;
    const draft = deep(gs);
    let local;
    let localError = null;
    try {
      local = op.local(draft, ...args);
    } catch (error) {
      if (!(error instanceof E.GameError)) throw error;
      localError = error;
      if (!(op.serverFirst && mode === "online")) { set({ error: error.message }); get().toast(t(error.message), "error"); return null; }
    }
    // An op marked forcesOffline (a money move with no backend route) would be wiped by the next
    // server sync, so it switches the game to offline play first. All current ops have routes.
    const forcesOffline = Boolean(op.forcesOffline);
    if (mode === "online" && forcesOffline && !localError) {
      get().goOffline(op.label === "Bank deposit" ? t("Recurring deposit") : t(op.label), { announce: true });
    }
    const localOnly = op.localOnly || forcesOffline;
    if (mode === "online" && op.server && !localOnly) {
      set({ busy: true });
      try {
        const res = await op.server(...args);
        const serverView = await api.fetchServerState();
        let next = adopt(serverView, draft);
        if (kind === "finishTutorial") next.tutorial_log = draft.tutorial_log;
        get().commit({ gs: next, busy: false });
        return op.fromServer ? op.fromServer(res, local) : res;
      } catch (error) {
        set({ busy: false });
        if (localError) { set({ busy: false, error: localError.message }); get().toast(t(localError.message), "error"); return null; }
        const status = Number(error?.status || error?.response?.status || 0);
        if (status === 404 || status === 405) {
          console.debug(`${op.label} route is not available; continuing locally.`);
          get().commit({ gs: draft });
          return local;
        }
        if (error instanceof TypeError || status >= 500) {
          get().toast(t("The server is temporarily unavailable. Continuing offline."), "error");
          get().goOffline(t("Backend unavailable"));
        } else {
          // The backend refused a move the game rules allow (e.g. /game/next-year after Month 1).
          set({ error: errorText(error) });
          get().goOffline(`${t(op.label)}: ${errorText(error)}`, { announce: true });
        }
      }
    } else if (mode === "online" && !op.server && !localOnly) {
      get().goOffline(op.label);
    }
    if (localError) { set({ error: localError.message }); get().toast(t(localError.message), "error"); return null; }
    get().commit({ gs: draft });
    return local;
  },

  // ---------------- game flow ----------------
  startOnline: (player, { persona, goal, target }) => {
    // If join fell back to mock data (server unreachable), the state isn't a real engine state:
    // start a proper local game instead of building one from the mock meters.
    if (api.isOfflineMode?.() || !Number.isFinite(Number(player?.state?.price_index))) {
      get().startOffline({ nickname: player?.nickname, persona, goal, target });
      set({ offlineReason: t("Backend unavailable") });
      return;
    }
    const gs = adopt(player?.state || {}, null);
    if (!gs.phase) gs.phase = "tutorial";
    const offline = api.isOfflineMode?.() || false;
    set({
      gs, mode: offline ? "offline" : "online", localGame: false,
      offlineReason: offline ? "Backend unavailable" : null, ui: newUi(persona, goal, target),
    });
  },
  startOffline: ({ nickname, persona, goal, target }) => {
    set({ player: null, token: null, gs: E.newState(nickname || "Player", null, E.PROFILES[persona] ? persona : E.DEFAULT_PROFILE), mode: "offline", localGame: true, offlineReason: "Playing offline", ui: newUi(persona, goal, target) });
  },
  continueSavedGame: () => {
    const { gs } = get();
    if (!gs) return false;
    if (gs.phase === "tutorial" || (gs.phase === "year" && !get().ui.planned)) return "/plan";
    if (gs.phase === "finished") return "/finale";
    if (gs.phase === "report") return "/month-end";
    return "/map";
  },
  newGame: () => set({
    player: null, token: null, gs: null, state: null, mode: get().offlineForced ? "offline" : "online",
    localGame: false, offlineReason: null, ui: newUi(), toasts: [], floats: [],
  }),
  savePreQuizScore: (score) => set({ preQuizScore: Math.max(0, Math.min(5, Math.round(Number(score) || 0))) }),
  recordFinaleAnswer: (correct, isScam) => {
    const ui = get().ui;
    get().setUi({
      finaleScamIndex: Math.min(3, (ui.finaleScamIndex || 0) + 1),
      finaleScamsCorrect: (ui.finaleScamsCorrect || 0) + (correct ? 1 : 0),
      finaleScamsSpotted: (ui.finaleScamsSpotted || 0) + (correct && isScam ? 1 : 0),
    });
  },
  finishFinaleQuiz: (score) => {
    const postQuizScore = Math.max(0, Math.min(5, Math.round(Number(score) || 0)));
    const runHistory = get().runHistory.slice();
    if (runHistory.length) {
      const run = runHistory[0];
      const scores = (run.scores || [0, 0, 0, 0, run.happiness || 0]).slice();
      const gameSafety = Number(run.final?.scam_accuracy) || 0;
      const finaleSafety = (Number(get().ui.finaleScamsCorrect) || 0) / 3 * 100;
      scores[3] = Math.round((gameSafety + finaleSafety) / 2);
      scores[4] = Math.round(((Number(run.happiness) || 0) + postQuizScore * 20) / 2);
      runHistory[0] = { ...run, scores, post_quiz_score: postQuizScore, pre_quiz_score: get().preQuizScore };
    }
    set({ postQuizScore, runHistory });
    get().setUi({ finalQuizComplete: true });
  },
  setOfflineForced: (offlineForced) => {
    api.setOfflineMode?.(offlineForced);
    const online = typeof navigator === "undefined" || navigator.onLine;
    set({
      offlineForced,
      mode: offlineForced || !online || get().localGame ? "offline" : "online",
      offlineReason: offlineForced ? "Offline mode is on" : null,
    });
  },
  setNetworkOnline: (online) => {
    api.setNetworkOnline?.(online);
    set((store) => ({
      mode: store.offlineForced || !online || store.localGame ? "offline" : "online",
      offlineReason: store.offlineForced ? "Offline mode is on" : online ? null : "No network connection",
    }));
  },
  catalogue: () => (get().gs ? E.storeCatalogue(get().gs) : []),
  products: () => (get().gs ? E.availableProducts(get().gs) : []),

  buyItem: async (itemId) => {
    const res = await get().step("buy", itemId);
    if (res) get().setUi({ lastBuy: res });
    return res;
  },
  finishTutorial: async (answer) => {
    const res = await get().step("finishTutorial", answer);
    if (res) get().setUi({ tutorialResult: res, planned: false });
    return res;
  },
  submitPlan: async (autoSave) => {
    const res = await get().step("autoSave", autoSave);
    if (res) get().setUi({ planned: true });
    return res;
  },
  deposit: (args) => get().step("deposit", args),
  withdraw: (args) => get().step("withdraw", args),
  buyInsurance: async () => {
    const result = await get().step("insurance");
    if (result) get().setUi({ insurance: true });
    return result;
  },
  takeBreak: (amount = 3) => {
    const gs = get().gs;
    if (!gs || gs.phase !== "year") return false;
    const draft = deep(gs);
    draft.happiness = Math.min(100, Math.max(0, Number(draft.happiness || 0) + amount));
    get().commit({ gs: draft });
    return true;
  },

  // Opens this year's event card (draws it if needed).
  // kind: "regular" (mailbox card) or "emergency" (one every year).
  openEvent: async (kind = "regular") => {
    if (eventInFlight) return eventInFlight;
    eventInFlight = get().openEventOnce(kind).finally(() => { eventInFlight = null; });
    return eventInFlight;
  },
  openEventOnce: async (kind = "regular") => {
    const { gs } = get();
    if (!gs || gs.phase !== "year" || get().busy) return null;
    const noneKey = kind === "emergency" ? "emergencyNone" : "eventNone";
    if (!gs.pending_event && E.yearHad(gs, E.EVENTS, kind)) {
      if (kind === "regular") get().toast(t("You've already had this year's event."));
      return null;
    }
    const event = gs.pending_event || (await get().step("drawEvent", kind));
    if (!event && get().busy) return null;
    if (!event) {
      if (kind === "regular") get().toast(t("Nothing new in the mailbox this year."));
      get().setUi({ [noneKey]: get().gs?.year });
      return null;
    }
    get().setUi({ modal: { type: event.type === "emergency" ? "emergency" : "event", event } });
    return event;
  },
  chooseEvent: async (index) => {
    const modal = get().ui.modal;
    const res = await get().step("choose", index);
    if (res) get().setUi({ modal: { ...modal, outcome: { ...res, choiceIndex: index } } });
    return res;
  },
  payEmergency: async () => {
    const modal = get().ui.modal;
    const res = await get().step("emergency");
    if (res) get().setUi({ modal: { ...modal, outcome: res } });
    return res;
  },
  openScam: () => {
    const { gs, ui } = get();
    if (!gs || gs.phase !== "year") return null;
    if (ui.scamDone[gs.year]) { get().toast(t("No new messages this year.")); return null; }
    const scam = scamForYear(gs, ui.scamsSeen);
    if (!scam) return null;
    get().setUi({ modal: { type: "scam", scam } });
    return scam;
  },
  answerScam: async (saysScam, toolsUsed = []) => {
    const { ui, gs } = get();
    const modal = ui.modal;
    if (!modal?.scam) return null;
    const res = await get().step("scam", { scam_id: modal.scam.id, says_scam: Boolean(saysScam) });
    if (res) {
      get().setUi({
        modal: { ...modal, outcome: { ...res, toolsUsed } },
        scamDone: { ...get().ui.scamDone, [gs.year]: true },
        scamsSeen: [...new Set([...get().ui.scamsSeen, modal.scam.id])],
      });
    }
    return res;
  },
  closeModal: () => {
    get().setUi({ modal: null });
    if (get().ui.closingYear) get().endYear();
  },

  // END YEAR: the year's event and scam card must be seen first, then the year is simulated.
  endYear: async () => {
    const { gs, ui } = get();
    if (!gs || gs.phase !== "year" || get().busy) return null;
    get().setUi({ closingYear: true });
    // The year's two cards come first: the mailbox card, then this year's emergency.
    if (gs.pending_event) { if (await get().openEvent()) return null; }
    if (!E.yearHad(get().gs, E.EVENTS, "regular") && get().ui.eventNone !== gs.year) {
      if (await get().openEvent("regular")) return null;
    }
    if (!E.yearHad(get().gs, E.EVENTS, "emergency") && get().ui.emergencyNone !== gs.year) {
      if (await get().openEvent("emergency")) return null;
    }
    if (!get().ui.scamDone[gs.year] && get().openScam()) return null;
    const res = await get().step("nextYear");
    get().setUi({ closingYear: false });
    if (!res) return null;
    get().setUi({ beginSummary: res.begin_summary, lastReport: res.year_end_report, emergency: res.emergency || null });
    if (get().gs?.phase === "finished") {
      const final = E.finalScore(get().gs);
      const finalState = get().gs;
      const income = Number(res.year_end_report?.income) || 0;
      const budgetScore = income > 0
        ? Math.max(0, Math.min(100, Math.round((Number(res.year_end_report?.surplus_or_deficit || 0) / income / 0.3) * 100)))
        : 0;
      const emergencyTarget = 3 * (E.FIXED_BILLS + E.ESSENTIALS) * (Number(finalState.price_index) || 1);
      const savingsScore = Math.max(0, Math.min(100, Math.round((E.savingsBalance(finalState) / Math.max(1, emergencyTarget)) * 100)));
      const investmentValue = (finalState.holdings || [])
        .filter((holding) => holding.product !== "savings_account")
        .reduce((total, holding) => total + Number(holding.amount || 0), 0);
      const investingScore = Math.max(0, Math.min(100, Math.round((investmentValue / Math.max(1, emergencyTarget)) * 100)));
      const safetyScore = final.scam_accuracy ?? 0;
      const run = {
        id: `${Date.now()}-${get().gs.seed}`,
        date: new Date().toISOString(),
        persona: get().ui.persona,
        net_worth: final.net_worth,
        happiness: final.happiness,
        scores: [budgetScore, savingsScore, investingScore, safetyScore, final.happiness],
        scams_spotted: get().gs.scam_stats?.correct || 0,
        goal_reached: final.net_worth >= (get().ui.goal || Infinity),
        final,
      };
      get().commit({ runHistory: [run, ...get().runHistory].slice(0, 30) });
    }
    return res;
  },
  // From the report: start the next year's planner.
  startNextYear: async () => {
    const res = await get().step("openYear");
    if (res) get().setUi({ planned: false, insurance: false, lastReport: null, beginSummary: null, emergency: null });
    return res;
  },
  rewind: async () => {
    const seenBefore = num(get().gs?.scam_stats?.seen);
    const res = await get().step("rewind");
    if (res) {
      const gs = get().gs;
      const scamDone = { ...get().ui.scamDone };
      if (num(gs.scam_stats?.seen) < seenBefore) scamDone[gs.year] = false;
      get().setUi({ modal: null, closingYear: false, scamDone, eventNone: null, emergencyNone: null, planned: gs.phase === "year", lastReport: gs.phase === "report" ? get().ui.lastReport : null });
      get().toast(t("Rewound to just before your last decision."));
    }
    return res;
  },
  unlockViaReel: async (reelId) => {
    const { gs, ui } = get();
    if (!gs || !reelId || reelUnlocksInFlight.has(reelId) || (ui.reelsViewed || []).includes(reelId)) return [];
    const reel = E.REELS?.find((item) => item.id === reelId);
    if (!reel) return [];
    reelUnlocksInFlight.add(reelId);
    try {
      const unlockedBefore = new Set(gs.unlocked || []);
      const ids = Array.isArray(reel.unlocks) ? reel.unlocks : [];
      let next = deep(gs);
      ids.forEach((id) => E.markReelWatched(next, id));
      if (ids.length && get().mode === "online") {
        try {
          const result = await api.watchReelEarly(reelId);
          if (result?.state) next = adopt(result.state, gs);
        } catch (error) {
          const status = Number(error?.status || 0);
          if (status === 404 || status === 405 || error instanceof TypeError || status >= 500) {
            get().goOffline("reel unlock");
            get().toast(t("Reel unlock saved locally while offline."));
          } else {
            get().setError(error);
            return [];
          }
        }
      }
      const unlockedNow = ids.filter((id) => !unlockedBefore.has(id) && (next.unlocked || []).includes(id));
      get().commit({
        gs: next,
        ui: {
          ...get().ui,
          reelsViewed: [...new Set([...(get().ui.reelsViewed || []), reelId])],
          reelsWatched: [...new Set([...(get().ui.reelsWatched || []), reelId])],
        },
      });
      if (unlockedNow.length) {
        get().toast(t("Unlocked early!"), "success");
        get().setUi({
          insuranceUnlocked: get().ui.insuranceUnlocked || ids.includes("insurance"),
          bubbles: [...get().ui.bubbles, { who: "anna", name: "Anna", lines: [t("Unlocked early!"), t("A little learning opens new doors.")] }],
        });
      }
      return unlockedNow;
    } finally {
      reelUnlocksInFlight.delete(reelId);
    }
  },
  markCelebrated: () => get().setUi({ celebrated: true }),

  // Anna / Bank Didi bubbles when a product unlocks (unlock years come from the engine).
  queueUnlockBubbles: () => {
    const { gs, ui } = get();
    if (!gs) return;
    const fresh = (gs.unlocked || []).filter((id) => !ui.seenUnlocks.includes(id));
    const extra = gs.phase === "year" && gs.year >= 1 && !ui.seenUnlocks.includes("insurance") ? ["insurance"] : [];
    const keys = [...fresh, ...extra];
    if (!keys.length) return;
    const bubbles = keys.map(speakerFor).filter(Boolean);
    set({ ui: { ...ui, seenUnlocks: [...ui.seenUnlocks, ...keys], bubbles: [...ui.bubbles, ...bubbles] } });
  },
  dismissBubble: () => set((store) => ({ ui: { ...store.ui, bubbles: store.ui.bubbles.slice(1) } })),
}), {
  name: "pocket-quest-save-v2",
  partialize: (store) => ({
    player: store.player,
    token: store.token,
    state: store.state,
    language: store.language,
    translations: store.translations,
    gs: store.gs,
    mode: store.mode,
    offlineForced: store.offlineForced,
    localGame: store.localGame,
    offlineReason: store.offlineReason,
    ui: { ...store.ui, modal: null, closingYear: false },
    runHistory: store.runHistory,
    preQuizScore: store.preQuizScore,
    postQuizScore: store.postQuizScore,
  }),
  onRehydrateStorage: () => (store) => {
    if (!store) return;
    api.restoreSession?.(store.token, store.offlineForced);
    useGameStore.setState((current) => ({
      busy: false,
      mode: current.offlineForced || current.localGame ? "offline" : current.mode,
      translations: {
        ...current.translations,
        ...(BUNDLED_TRANSLATIONS[current.language?.toLowerCase()] || EN),
      },
      ui: { ...newUi(current.ui?.persona, current.ui?.goal, current.ui?.target), ...current.ui },
    }));
  },
}));

api.setApiErrorHandler?.((error) => {
  const store = useGameStore.getState();
  store.toast(t("The server is temporarily unavailable. Continuing offline."), "error");
  useGameStore.setState({ mode: "offline", offlineReason: t("Backend unavailable") });
});

export function t(key) {
  const store = useGameStore.getState();
  const bundled = BUNDLED_TRANSLATIONS[store.language?.toLowerCase()] || EN;
  return store.translations[key] || bundled[key] || EN[key] || key;
}

export function tr(value) {
  const language = useGameStore.getState().language?.toLowerCase() || "en";
  if (typeof value === "string") return useGameStore.getState().translations[value] || value;
  if (!value || typeof value !== "object") return "";
  return value[language] || value.en || "";
}
