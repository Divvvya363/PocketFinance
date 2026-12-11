import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MAX_YEAR, t, useGameStore, view } from "../store.js";
import PixelPie from "../components/PixelPie.jsx";
import { Hearts, rupees } from "../components/meters.jsx";
import { Anna } from "../components/Sprites.jsx";
import { titleFromId } from "../components/EventModal.jsx";

const EXPENSE_LABELS = {
  bills: "Bills", essentials: "Essentials", needs: "Needs", wants: "Wants", events: "Surprises & scams", premiums: "Insurance", loan_payments: "Loan EMIs",
};
const LEAK_KEYS = ["wants", "events", "loan_payments"];
const BANK_LESSONS = {
  1: {
    reel: "fixed-deposit",
    title: "FD: a known rate, less access",
    text: "A fixed deposit locks money for a chosen term. Keep emergency savings accessible; breaking an FD early may reduce its return.",
  },
  3: {
    reel: "long-term-saving",
    title: "Long-term saving has a lock-in",
    text: "PPF is designed for a long horizon. Check the lock-in and rules, and do not use money you may need soon.",
  },
  7: {
    reel: "sip-index-funds",
    title: "Market investments can fall",
    text: "Index funds and mutual funds are not guaranteed deposits. Learn about risk and keep short-term goals out of the market.",
  },
};

function RewindIcon() {
  return <svg className="rewind-icon" viewBox="0 0 16 16" aria-hidden="true" shapeRendering="crispEdges">
    <path d="M7 2 1 7l6 5V9c4 0 6 1 7 4 1-6-1-9-7-9V2Z" fill="currentColor" />
  </svg>;
}

function IncomeBars({ months = [], summary }) {
  const max = Math.max(1, ...months);
  const avg = months.length ? months.reduce((a, b) => a + b, 0) / months.length : 0;
  return (
    <div className="income-chart" aria-label={`${t("Income by month. Lowest")} ${rupees(summary?.lowest)}, ${t("highest")} ${rupees(summary?.highest)}`}>
      {months.map((value, index) => (
        <span key={index} className={value < 0.8 * avg ? "thin" : "good"} style={{ height: `${Math.max(6, (value / max) * 100)}%` }} title={`${t("Month")} ${index + 1}: ${rupees(value)}`} />
      ))}
    </div>
  );
}

function Celebration({ goal, onClose }) {
  return (
    <div className="modal-scrim celebrate" onClick={onClose}>
      <div className="confetti" aria-hidden="true">{Array.from({ length: 28 }, (_, i) => <span key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 7) * 0.18}s` }} />)}</div>
      <div className="pixel-window modal-window pop-in" role="dialog" aria-modal="true">
        <div className="window-title"><span>{t("GOAL REACHED!")}</span></div>
        <div className="modal-body center">
          <Anna size={6} />
          <p className="intro-text">{t("Net worth passed")} {rupees(goal)} {t("before Year")} {MAX_YEAR}!</p>
          <button className="pixel-btn submit-btn start-btn" onClick={onClose}>{t("YAAY")} ▸</button>
        </div>
      </div>
    </div>
  );
}

export default function MonthEnd() {
  const navigate = useNavigate();
  const gs = useGameStore((store) => store.gs);
  const ui = useGameStore((store) => store.ui);
  const busy = useGameStore((store) => store.busy);
  const startNextYear = useGameStore((store) => store.startNextYear);
  const rewind = useGameStore((store) => store.rewind);
  const markCelebrated = useGameStore((store) => store.markCelebrated);
  const [confirming, setConfirming] = useState(false);
  const language = useGameStore((store) => store.language);
  const phase = gs?.phase;

  useEffect(() => {
    if (phase === "finished") navigate("/finale", { replace: true });
    if (phase === "year") navigate(ui.planned ? "/map" : "/plan");
    if (phase === "tutorial") navigate("/plan");
  }, [phase, ui.planned, navigate]);

  if (!gs || !["report", "finished"].includes(phase)) {
    return (
      <section className="placeholder-page"><div className="pixel-window placeholder-window">
        <div className="window-title"><span>{t("YEAR-END REPORT")}</span></div><p>{gs ? t("Finish the year in town to see the report.") : t("Join a class first.")}</p>
        <Link className="pixel-btn" to={gs ? "/map" : "/"}>{gs ? t("BACK TO TOWN") : t("GO TO JOIN")}</Link></div></section>
    );
  }

  const v = view(gs);
  const r = ui.lastReport || {};
  const begin = ui.beginSummary || {};
  const expenses = r.expenses || {};
  const leak = LEAK_KEYS.filter((k) => (expenses[k] || 0) > 0).sort((a, b) => expenses[b] - expenses[a])[0] || null;
  const surplus = r.surplus_or_deficit ?? 0;
  const goalPct = Math.max(0, Math.min(100, Math.round(((v.net_worth || 0) / Math.max(1, ui.goal || 1)) * 100)));
  const showCelebration = (v.net_worth || 0) >= (ui.goal || Infinity) && !ui.celebrated;
  const finished = phase === "finished";
  const bankLesson = BANK_LESSONS[Number(r.year ?? gs.year)];

  async function goNext() {
    if (finished) { navigate("/finale"); return; }
    if (await startNextYear()) navigate("/plan");
  }
  async function doRewind() {
    setConfirming(false);
    await rewind();
  }

  return (
    <section className={`report-page lang-${language.toLowerCase()}`}>
      <div className="pixel-window report-card pop-in">
        <div className="window-title"><span>{t("YEAR")} {r.year ?? gs.year} {t("REPORT CARD")}</span></div>
        <div className="modal-body">
          <p className="eyebrow ink">{String(r.stage?.name || v.stage?.name || "").toUpperCase()}</p>

          <h2 className="section-head">{t("INCOME, MONTH BY MONTH")}</h2>
          <IncomeBars months={r.income_by_month || []} summary={r.income_summary} />
          <p className="plan-sub small">
            {begin.dry_spell ? `🌧 ${t("A dry spell hit this year.")} ` : ""}
            {r.income_summary ? `${t("Safe budget next year:")} ${rupees(r.income_summary.suggested_budget)}/${t("month")}.` : ""}
            {r.borrowed_for_gaps > 0 ? ` ${t("Borrowed")} ${rupees(r.borrowed_for_gaps)} ${t("to cover thin months.")}` : ""}
          </p>

          <ul className="bill-list">
            <li><span>{t("Income")}</span><b className="gain-text">{rupees(r.income)}</b></li>
            {r.investment_returns ? <li><span>{t("Interest & returns")}</span><b className="gain-text">+{rupees(r.investment_returns)}</b></li> : null}
            <li><span>{t("Expenses")}</span><b className="loss-text">-{rupees(r.total_expenses)}</b></li>
            <li className={`total-row ${surplus >= 0 ? "gain" : "loss"}`}><span>{surplus >= 0 ? t("SURPLUS") : t("DEFICIT")}</span><b>{rupees(surplus)}</b></li>
          </ul>

          <h2 className="section-head">{t("WHERE IT WENT")}</h2>
          <PixelPie slices={Object.keys(EXPENSE_LABELS).map((key) => ({ key, label: EXPENSE_LABELS[key], value: expenses[key] || 0 }))} highlight={leak} />
          {leak && <p className="leak-note">🕳 {t("Biggest leak you control:")} <b>{t(EXPENSE_LABELS[leak])}</b> ({rupees(expenses[leak])})</p>}

          {(r.events || []).length > 0 && (
            <ul className="flag-list">{r.events.map((e) => <li key={e.id}>📬 {t(titleFromId(e.id))}{e.choice ? `: ${t(e.choice)}` : e.cost_you_paid != null ? `: ${t("paid")} ${rupees(e.cost_you_paid)}` : ""}</li>)}</ul>
          )}
          {(r.maturities || []).map((m) => <p key={m.product} className="tip-box">🎉 {t(m.product)} {t("matured:")} {rupees(m.amount)} {t("back in your wallet.")}</p>)}
          {(r.warnings || []).map((w) => <p key={w} className="leak-note">⚠ {w}</p>)}

          <h2 className="section-head">{t("GOAL")} {rupees(ui.goal)}</h2>
          <div className="goal-strip"><span className="goal-track"><span style={{ width: `${goalPct}%` }} /></span><span>{goalPct}%</span></div>
          <div className="report-stats">
            <span>{t("NET WORTH")}<b>{rupees(r.net_worth ?? v.net_worth)}</b></span>
            <span>{t("IN YEAR-1 RUPEES")}<b>{rupees(r.net_worth_in_year1_rupees ?? v.net_worth)}</b></span>
            <span>{t("HAPPINESS")}<Hearts value={r.happiness ?? v.happiness} /></span>
            <span>{t("CREDIT SCORE")}<b>{Math.round(r.credit_score ?? v.credit_score)}</b></span>
            {(r.loans_outstanding ?? 0) > 0 && <span>{t("LOANS LEFT")}<b>{rupees(r.loans_outstanding)}</b></span>}
          </div>

          {r.lesson && <div className="lesson-box"><b>{t("LESSON OF THE YEAR")}</b><br />{r.lesson}</div>}
          {bankLesson && <div className="lesson-box">
            <b>{t(bankLesson.title)}</b><br />{t(bankLesson.text)}
            <Link className="pixel-btn reel-btn" to={`/reels?id=${encodeURIComponent(bankLesson.reel)}`}>▶ {t("LEARN MORE IN THIS REEL")}</Link>
          </div>}
          {r.suggested_reel && r.suggested_reel !== bankLesson?.reel && <Link className="pixel-btn reel-btn" to={`/reels?id=${encodeURIComponent(r.suggested_reel)}`}>▶ {t("WATCH THE 30-SEC REEL")}</Link>}

          <div className="choice-list two report-actions">
            {!finished && <button className="pixel-btn close-btn" disabled={busy || !v.can_rewind} onClick={() => setConfirming(true)}><RewindIcon /> {t("REWIND")}</button>}
            <button className="pixel-btn start-btn" disabled={busy} onClick={goNext}>{finished ? `${t("FINALE")} ▸` : `${t("START YEAR")} ${gs.year + 1} ▸`}</button>
          </div>
        </div>
      </div>

      {confirming && (
        <div className="modal-scrim">
          <div className="pixel-window modal-window pop-in" role="dialog" aria-modal="true">
            <div className="window-title"><span>{t("REWIND?")}</span></div>
            <div className="modal-body">
              <div className="timelines">
                <div className="timeline now"><b>{t("THIS TIMELINE")}</b><span>{t("Net worth")} {rupees(v.net_worth)}</span><span>{surplus >= 0 ? t("Surplus") : t("Deficit")} {rupees(surplus)}</span></div>
                <div className="timeline alt"><b>{t("THE OTHER TIMELINE")}</b><span>{t("Back to just before your last decision.")}</span><span>{t("Same income months, same surprise card. Only your choices change.")}</span></div>
              </div>
              <div className="choice-list two">
                <button className="pixel-btn close-btn" onClick={() => setConfirming(false)}>{t("KEEP THIS ONE")}</button>
                <button className="pixel-btn danger-btn" onClick={doRewind}><RewindIcon /> {t("REWIND")}</button>
              </div>
            </div>
          </div>
        </div>
      )}
      {showCelebration && <Celebration goal={ui.goal} onClose={markCelebrated} />}
    </section>
  );
}
