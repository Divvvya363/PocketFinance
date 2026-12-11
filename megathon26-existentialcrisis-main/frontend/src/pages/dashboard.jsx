import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import * as E from "../engine/gameEngine.js";
import { debtTotal, t, useGameStore, view } from "../store.js";
import { Hearts, rupees } from "../components/meters.jsx";

function Achievement({ earned, children }) {
  return <div className={`achievement${earned ? " earned" : ""}`} aria-label={`${children}: ${t(earned ? "BADGE EARNED" : "BADGE NOT EARNED")}`}>
    <span>{earned ? "★" : "☆"}</span><b>{children}</b>
  </div>;
}

function ComparisonBar({ label, current, best, format = (value) => `${Math.round(value)}` }) {
  const max = Math.max(1, current, best);
  return (
    <div className="comparison-item">
      <b>{t(label)}</b>
      <div className="comparison-values">
        <span>{t("THIS RUN")} {format(current)}</span>
        <span>{t("YOUR BEST")} {format(best)}</span>
      </div>
      <div className="comparison-track" aria-label={`${t(label)}: ${t("this run")} ${format(current)}, ${t("your best")} ${format(best)}`}>
        <i style={{ width: `${Math.min(100, (current / max) * 100)}%` }} />
      </div>
      <div className="comparison-track best" aria-hidden="true"><i style={{ width: `${Math.min(100, (best / max) * 100)}%` }} /></div>
    </div>
  );
}

export default function Dashboard() {
  const runs = useGameStore((store) => store.runHistory);
  const gs = useGameStore((store) => store.gs);
  const ui = useGameStore((store) => store.ui);
  const player = useGameStore((store) => store.player);
  const language = useGameStore((store) => store.language);
  const [tab, setTab] = useState("my");

  const state = view(gs);
  const savings = E.savingsBalance(gs || {});
  const debtFree = debtTotal(state || {}) === 0;
  const emergencyFund = savings >= (E.FIXED_BILLS + E.ESSENTIALS);
  const scamStreak = Number(gs?.scam_stats?.streak || 0);
  const current = state ? {
    id: "current",
    nickname: player?.nickname || gs?.nickname || t("THIS RUN"),
    net_worth: state.net_worth || 0,
    happiness: state.happiness || 0,
    scams_spotted: state.scam_stats?.correct || 0,
    scam_accuracy: state.scam_stats?.seen ? (state.scam_stats.correct / state.scam_stats.seen) * 100 : 0,
    year: state.year || 0,
  } : null;
  const leaderboard = useMemo(() => [
    ...(current ? [current] : []),
    ...runs.map((run) => ({
      ...run,
      nickname: player?.nickname || t("Past run"),
      scam_accuracy: Number(run.final?.scam_accuracy) || 0,
    })),
  ].sort((a, b) => Number(b.net_worth || 0) - Number(a.net_worth || 0)), [current, runs, player]);
  const bestRun = runs.reduce((best, run) => !best || Number(run.net_worth) > Number(best.net_worth) ? run : best, null);
  const bestWorth = Number(bestRun?.net_worth || 0);
  const bestHappiness = Math.max(0, ...runs.map((run) => Number(run.happiness) || 0));
  const bestSafety = Math.max(0, ...runs.map((run) => Number(run.final?.scam_accuracy) || 0));
  const currentSafety = current?.scam_accuracy || 0;
  const struggling = Object.entries(ui.reelQuizAttempts || {})
    .filter(([, result]) => result.wrong > 0)
    .sort((a, b) => b[1].wrong - a[1].wrong)
    .slice(0, 3)
    .map(([id]) => E.REELS.find((reel) => reel.id === id))
    .filter(Boolean);

  return (
    <section className={`stats-page lang-${language.toLowerCase()}`}>
      <header className="stats-header"><p className="eyebrow">{t("YOUR MONEY JOURNEY")}</p><h1>{t("STATS & BADGES")}</h1></header>
      <div className="option-row stats-tabs" role="tablist" aria-label={t("Stats tabs")}>
        <button className={`pixel-btn${tab === "my" ? " active" : ""}`} role="tab" aria-selected={tab === "my"} onClick={() => setTab("my")}>{t("MY PLAYS")}</button>
        <button className={`pixel-btn${tab === "compare" ? " active" : ""}`} role="tab" aria-selected={tab === "compare"} onClick={() => setTab("compare")}>{t("COMPARE")}</button>
      </div>

      {tab === "my" && <div className="pixel-window stats-card">
        <div className="window-title"><span>{t("MY PAST PLAYS")}</span></div>
        <div className="modal-body">
          {runs.length ? <div className="past-runs">
            {runs.map((run) => <article className="past-run" key={run.id}>
              <b>{new Date(run.date).toLocaleDateString()}</b>
              <span>{t(String(E.PROFILES[run.persona]?.label || run.persona || "worker").replaceAll("_", " ").toUpperCase())}</span>
              <strong>{rupees(run.net_worth)}</strong>
              <span>♥ {Math.round(run.happiness || 0)} · {run.scams_spotted || 0} {t("scams spotted")}</span>
              <span className={run.goal_reached ? "gain-text" : "loss-text"}>{run.goal_reached ? t("GOAL REACHED") : t("GOAL IN PROGRESS")}</span>
              <div className="run-score-list">{(run.scores || []).slice(0, 5).map((score, index) => (
                <span key={index}>{t(["Budget", "Savings", "Investing", "Safety", "Money Confidence"][index] || "Score")} <b>{Math.round(Number(score) || 0)}</b></span>
              ))}</div>
            </article>)}
          </div> : <p className="place-hint">{t("Finish a run to save it here. Your current game is saved automatically.")}</p>}
        </div>
      </div>}

      {tab === "compare" && <div className="pixel-window stats-card">
        <div className="window-title"><span>{t("COMPARE WITH YOUR BEST")}</span></div>
        <div className="modal-body">
          {!current && <p className="place-hint">{t("Start a game to compare your current progress.")}</p>}
          {!bestRun && <p className="place-hint">{t("Finish a run to compare it with your future plays. This comparison stays on this device.")}</p>}
          {current && bestRun && <div className="comparison-list">
            <p className="place-hint">{t("Your current run compared with your best completed run.")}</p>
            <ComparisonBar label="NET WORTH" current={current.net_worth} best={bestWorth} format={rupees} />
            <ComparisonBar label="HAPPINESS" current={current.happiness} best={bestHappiness} format={(value) => `${Math.round(value)}%`} />
            <ComparisonBar label="SCAM ACCURACY" current={currentSafety} best={bestSafety} format={(value) => `${Math.round(value)}%`} />
          </div>}
          <h2 className="section-head">{t("PERSONAL LEADERBOARD")}</h2>
          <p className="place-hint">{t("Ranked by net worth across this device's saved plays.")}</p>
          <div className="leaderboard">
            {leaderboard.length ? leaderboard.map((row, index) => <div className="leader-row" key={`${row.id}-${index}`}>
              <b>#{index + 1} {row.nickname}{row.id === "current" ? ` · ${t("THIS RUN")}` : ""}</b>
              <strong>{rupees(row.net_worth)}</strong><span>♥ {Math.round(row.happiness || 0)}</span>
            </div>) : <p className="place-hint">{t("No plays saved yet.")}</p>}
          </div>
          {current && <div className="class-stat-grid">
            <div><span>{t("Reels watched")}</span><b>{(ui.reelsViewed || ui.reelsWatched || []).length}</b></div>
            <div><span>{t("Concepts to revisit")}</span>
              {struggling.length ? <b>{struggling.map((reel) => t(reel.topic.toUpperCase())).join(", ")}</b> : <b>{t("None yet")}</b>}
            </div>
          </div>}
        </div>
      </div>}

      {tab === "my" && <div className="pixel-window stats-card">
        <div className="window-title"><span>{t("ACHIEVEMENTS")}</span></div>
        <div className="modal-body achievement-list">
          <Achievement earned={emergencyFund || runs.some((run) => (run.scores || [])[4] >= 100)}>{t("FIRST EMERGENCY FUND")}</Achievement>
          <Achievement earned={scamStreak >= 3 || runs.some((run) => (run.scams_spotted || 0) >= 3)}>{t("SCAM SPOTTER")}</Achievement>
          <Achievement earned={debtFree}>{t("DEBT FREE")}</Achievement>
        </div>
      </div>}
      <div className="stats-actions">
        <Link className="pixel-btn start-btn" to="/map">{t("BACK TO MAP")} ▸</Link>
        {state && <span className="stats-current">{t("NOW")} <b>{rupees(state.net_worth)}</b> <Hearts value={state.happiness} /></span>}
      </div>
    </section>
  );
}
