import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import * as E from "../engine/gameEngine.js";
import { MAX_YEAR, t, useGameStore, view } from "../store.js";
import PixelPie from "../components/PixelPie.jsx";
import { Anna } from "../components/Sprites.jsx";
import { rupees } from "../components/meters.jsx";

const STEP = 100;

function Jar({ color, pct }) {
  const level = Math.round(Math.max(0, Math.min(1, pct)) * 18);
  return (
    <svg viewBox="0 0 16 24" width="48" height="72" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="4" y="0" width="8" height="2" fill="#8c5738" />
      <rect x="3" y="2" width="10" height="2" fill="#1a1a4a" />
      <rect x="1" y="4" width="14" height="20" fill="#1a1a4a" />
      <rect x="2" y="5" width="12" height="18" fill="#e9f6fb" />
      <rect x="2" y={23 - level} width="12" height={level} fill={color} />
      <rect x="3" y="7" width="1" height="6" fill="#fff" opacity=".8" />
    </svg>
  );
}

// Month 1: bills are already paid; buy needs/wants at the store, then work out your savings.
function Tutorial() {
  const gs = useGameStore((store) => store.gs);
  const busy = useGameStore((store) => store.busy);
  const buyItem = useGameStore((store) => store.buyItem);
  const finishTutorial = useGameStore((store) => store.finishTutorial);
  const v = view(gs);
  const log = v?.log || {};
  const income = v?.base_income ?? E.START_INCOME;
  const expenses = (log.bills || 0) + (log.needs || 0) + (log.wants || 0);
  const savings = income - expenses;
  const items = gs ? E.storeCatalogue(gs) : [];

  return (
    <div className="pixel-window planner-window pop-in">
      <div className="window-title"><span>{t("MONTH 1 · PRACTICE")}</span></div>
      <div className="modal-body">
        <div className="tutor-row"><Anna size={4} /><p className="intro-text speech">{t("Bills are paid. Buy the month's needs, maybe a treat, then work out what's left!")}</p></div>
        <ul className="bill-list">
          <li><span>{t("Income this month")}</span><b className="gain-text">{rupees(income)}</b></li>
          <li><span>{t("Bills (rent, power, phone)")} <small>{t("auto-paid")}</small></span><b className="loss-text">-{rupees(log.bills)}</b></li>
          <li><span>{t("Needs bought")}</span><b className="loss-text">-{rupees(log.needs)}</b></li>
          <li><span>{t("Wants bought")}</span><b className="loss-text">-{rupees(log.wants)}</b></li>
          <li><span>{t("Wallet now")}</span><b>{rupees(v?.wallet)}</b></li>
        </ul>
        <h2 className="section-head">{t("KIRANA STORE")}</h2>
        <div className="choice-list">
          {items.map((item) => (
            <button key={item.id} className="pixel-btn choice-btn" disabled={busy || (v?.wallet ?? 0) < item.cost} onClick={() => buyItem(item.id)}>
              <span>{t(item.name)}</span>
              <span className="tag-row">
                <span className={`tag ${item.category === "need" ? "need" : "want"}`}>{t(item.category.toUpperCase())}</span>
                <span className="tag loss">-{rupees(item.cost)}</span>
                {item.happiness > 0 && <span className="tag gain">+{item.happiness} {t("happiness")}</span>}
              </span>
            </button>
          ))}
        </div>
        <div className="goal-math">
          <span>{t("SAVINGS THIS MONTH")}</span>
          <b className={savings >= 0 ? "gain-text" : "loss-text"}>{rupees(income)} - {rupees(expenses)} = {rupees(savings)}</b>
        </div>
        <button className="pixel-btn submit-btn start-btn" disabled={busy} onClick={() => finishTutorial()}>{t("FINISH MONTH 1")} ▸</button>
      </div>
    </div>
  );
}

function TutorialResult({ result, onNext }) {
  const pie = result.pie || {};
  return (
    <div className="pixel-window planner-window pop-in">
      <div className="window-title"><span>{t("MONTH 1 RESULT")}</span></div>
      <div className="modal-body">
        <p className={`verdict ${result.savings >= 0 ? "gain" : "loss"}`}>{result.message}</p>
        <PixelPie slices={[
          { key: "bills", label: t("Bills"), value: pie.bills },
          { key: "needs", label: t("Needs"), value: pie.needs },
          { key: "wants", label: t("Wants"), value: pie.wants },
          { key: "surplus", label: t("Savings"), value: Math.max(0, result.savings) },
        ]} />
        <p className="tip-box">{t("Whatever is left becomes your starting money for Year 1.")}</p>
        <button className="pixel-btn submit-btn start-btn" onClick={onNext}>{t("PLAN YEAR 1")} ▸</button>
      </div>
    </div>
  );
}

function YearPlanner() {
  const navigate = useNavigate();
  const gs = useGameStore((store) => store.gs);
  const goal = useGameStore((store) => store.ui.goal);
  const submitPlan = useGameStore((store) => store.submitPlan);
  const v = view(gs);
  const summary = gs ? E.incomeSummary(gs) : null;
  const priceIndex = v?.price_index ?? 1;
  const bills = Math.round(E.FIXED_BILLS * priceIndex);
  const essentials = Math.round(E.ESSENTIALS * priceIndex);
  const fixed = bills + essentials;
  const average = v?.base_income ?? E.START_INCOME;
  const safe = summary?.suggested_budget ?? average;
  // Safe room: what the thinnest months leave after bills. With a volatile income this is often 0,
  // so the slider's range uses the average month instead; the game skips saving in months that
  // can't cover the bills (same rule as the backend), and the planner warns above the safe room.
  const safeRoom = Math.max(0, Math.floor((safe - fixed) / STEP) * STEP);
  const maxSave = Math.max(safeRoom, Math.floor((average - fixed) / STEP) * STEP, 10 * STEP);
  const [autoSave, setAutoSave] = useState(() => Math.min(maxSave, Math.round((v?.auto_save ?? 0) / STEP) * STEP));
  const wants = Math.max(0, average - fixed - autoSave);
  const aboveSafe = autoSave > safeRoom;
  const yearsLeft = Math.max(1, MAX_YEAR - (v?.year ?? 1) + 1);
  const needPerYear = Math.max(0, Math.ceil(((goal ?? 0) - (v?.net_worth ?? 0)) / yearsLeft));
  const jars = [
    { key: "needs", label: t("BILLS + ESSENTIALS"), color: "#5a78e8", value: fixed, note: t("Auto-paid every month") },
    { key: "wants", label: t("WANTS"), color: "#ff6fa5", value: wants, note: t("What's left to spend") },
    { key: "save", label: t("AUTO-SAVE"), color: "#4dc66a", value: autoSave, note: t("Paid first, to savings") },
  ];

  async function lockPlan() {
    if (await submitPlan(autoSave)) navigate("/map");
  }

  return (
    <div className="pixel-window planner-window pop-in">
      <div className="window-title"><span>{t("YEAR")} {v?.year} {t("PLANNER")}</span></div>
      <div className="modal-body">
        <div className="income-line">
          <span>{t("AVERAGE MONTHLY INCOME")}</span><b>{rupees(average)}</b>{(v?.year ?? 1) > 1 && <span className="tag want">{t("VARIABLE INCOME!")}</span>}
        </div>
        {summary && summary.lowest !== summary.highest && (
          <p className="plan-sub">{t("Last year")}: {t("lowest")} {rupees(summary.lowest)} · {t("highest")} {rupees(summary.highest)} · {summary.thin_months} {t("thin month(s)")}</p>
        )}
        <p className="tip-box">💡 {t("Budget on the lower figure.")} {t("Safe monthly budget (average of your 3 thinnest months):")} <b>{rupees(safe)}</b></p>
        <p className="plan-sub">{t("Every month: bills")} {rupees(bills)} + {t("essentials")} {rupees(essentials)} {t("are paid automatically (prices rise ~5% a year).")}</p>

        <button className="pixel-btn template-btn" onClick={() => setAutoSave(Math.min(maxSave, Math.floor((average * 0.2) / STEP) * STEP))}>{t("50/30/20 TEMPLATE (SAVE 20%)")}</button>

        <div className="jar-grid three">
          {jars.map((jar) => (
            <div key={jar.key} className="jar-card">
              <span className="jar-label">{jar.label}</span>
              <Jar color={jar.color} pct={average ? jar.value / average : 0} />
              <b>{rupees(jar.value)}</b>
              <small>{jar.note}</small>
            </div>
          ))}
        </div>
        <label className="mini-slider">{t("AUTO-SAVE PER MONTH")} <b>{rupees(autoSave)}</b>
          <input type="range" className="pixel-range" min="0" max={maxSave} step={STEP} value={autoSave}
            style={{ "--fill": aboveSafe ? "#f28c28" : "#4dc66a" }} onChange={(event) => setAutoSave(Number(event.target.value))} />
        </label>
        <p className={`plan-sub small${aboveSafe ? " loss-text" : ""}`}>
          {t("Safe up to")} {rupees(safeRoom)}.{" "}
          {aboveSafe ? t("Above your safe budget: in thin months bills come first and that month's saving is skipped.") : ""}
        </p>
        <p className="plan-sub small">{t("Auto-save only happens in months where the bills are covered.")} {t("Net-worth goal")} {rupees(goal)} {t("needs about")} {rupees(needPerYear)} {t("more per year.")}</p>
        <button className="pixel-btn submit-btn start-btn" onClick={lockPlan}>{t("LOCK PLAN & GO TO TOWN")} ▸</button>
      </div>
    </div>
  );
}

export default function Planner() {
  const navigate = useNavigate();
  const gs = useGameStore((store) => store.gs);
  const ui = useGameStore((store) => store.ui);
  const setUi = useGameStore((store) => store.setUi);
  const phase = gs?.phase;

  useEffect(() => {
    if (phase === "report") navigate("/month-end");
    if (phase === "finished") navigate("/finale");
  }, [phase, navigate]);

  if (!gs) {
    return (
      <section className="placeholder-page"><div className="pixel-window placeholder-window">
        <div className="window-title"><span>{t("NO GAME YET")}</span></div><p>{t("Join a class to start.")}</p>
        <Link className="pixel-btn" to="/">{t("GO TO JOIN")}</Link></div></section>
    );
  }
  if (phase === "tutorial") return <section className="planner-page"><Tutorial /></section>;
  if (phase === "year" && ui.tutorialResult && !ui.tutorialSeen) {
    return <section className="planner-page"><TutorialResult result={ui.tutorialResult} onNext={() => setUi({ tutorialSeen: true })} /></section>;
  }
  if (phase === "year" && ui.planned) {
    return (
      <section className="placeholder-page"><div className="pixel-window placeholder-window">
        <div className="window-title"><span>{t("PLAN LOCKED IN")}</span></div><p>{t("Your plan for Year")} {gs.year} {t("is set. Time to visit the town!")}</p>
        <Link className="pixel-btn" to="/map">{t("GO TO TOWN")} ▸</Link></div></section>
    );
  }
  return <section className="planner-page"><YearPlanner key={gs.year} /></section>;
}
