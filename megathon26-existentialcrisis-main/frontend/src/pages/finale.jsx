import { useState } from "react";
import { useNavigate } from "react-router-dom";
import story from "../content/story.json";
import * as E from "../engine/gameEngine.js";
import { t, tr, useGameStore, view } from "../store.js";
import { Anna, MrLucky } from "../components/Sprites.jsx";
import KnowledgeCheck from "../components/KnowledgeCheck.jsx";
import { rupees } from "../components/meters.jsx";

const FINALE_SCAMS = [
  E.SCAMS.find((scam) => /sms/i.test(scam.channel || "")),
  E.SCAMS.find((scam) => /call/i.test(scam.channel || "")),
  E.SCAMS.find((scam) => /fake.*job|job.*fake/i.test(`${scam.id} ${scam.text}`)) ||
    E.SCAMS.find((scam) => /digital.arrest/i.test(`${scam.id} ${scam.text}`)),
].filter(Boolean);
const SCORE_LABELS = ["Budget", "Savings", "Investing", "Safety", "Money Confidence"];

function FinaleChallenge({ scam, index, onComplete }) {
  const [tool, setTool] = useState("");
  const [feedback, setFeedback] = useState(null);

  function answer(isScam) {
    setFeedback({ correct: Boolean(scam.is_scam) === isScam, isScam });
  }

  return (
    <section className="pixel-window finale-challenge pop-in">
      <div className="window-title"><span>{t("MR. LUCKY'S LAST CHALLENGE")} · {index + 1}/3</span></div>
      <div className="modal-body">
        <div className="finale-cast"><MrLucky size={5} /><span>{t(String(scam.channel || "SMS").toUpperCase())}</span></div>
        <p className="intro-text">{tr(scam.text)}</p>
        {!tool && <div className="option-row">
          {["PAUSE", "VERIFY", "CONSULT"].map((item) => (
            <button className="pixel-btn" key={item} onClick={() => setTool(item)}>{t(item)}</button>
          ))}
        </div>}
        {tool && !feedback && (
          <div className="pop-in">
            <p className="place-hint">{t(tool === "PAUSE" ? "Take a breath before you act." : tool === "VERIFY" ? "Check through an official channel, not the message." : "Ask someone you trust before responding.")}</p>
            <div className="option-row">
              <button className="pixel-btn danger-btn" onClick={() => answer(true)}>{t("THIS IS A SCAM")}</button>
              <button className="pixel-btn" onClick={() => answer(false)}>{t("THIS SEEMS GENUINE")}</button>
            </div>
          </div>
        )}
        {feedback && (
          <div className="outcome pop-in">
            <p className={`verdict ${feedback.correct ? "gain" : "loss"}`}>{feedback.correct ? t("CORRECT!") : t("NOT QUITE.")}</p>
            <p className="lesson-box">{tr(scam.explanation || scam.lesson)}</p>
            {(scam.red_flags || []).length > 0 && <ul className="flag-list">
              {scam.red_flags.map((flag) => <li key={flag}>{t(flag)}</li>)}
            </ul>}
            <button className="pixel-btn submit-btn start-btn" onClick={() => onComplete(feedback.correct, feedback.isScam)}>{t(index < 2 ? "NEXT MESSAGE" : "FINISH CHALLENGE")} ▸</button>
          </div>
        )}
      </div>
    </section>
  );
}

function Achievement({ earned, label }) {
  return <span className={`final-badge${earned ? " earned" : ""}`}>{earned ? "★" : "☆"} {t(label)}</span>;
}

export default function Finale() {
  const navigate = useNavigate();
  const gs = useGameStore((store) => store.gs);
  const ui = useGameStore((store) => store.ui);
  const runHistory = useGameStore((store) => store.runHistory);
  const language = useGameStore((store) => store.language);
  const preQuizScore = useGameStore((store) => store.preQuizScore);
  const postQuizScore = useGameStore((store) => store.postQuizScore);
  const recordFinaleAnswer = useGameStore((store) => store.recordFinaleAnswer);
  const finishFinaleQuiz = useGameStore((store) => store.finishFinaleQuiz);
  const newGame = useGameStore((store) => store.newGame);

  if (!gs) {
    return (
      <section className="placeholder-page"><div className="pixel-window placeholder-window">
        <div className="window-title"><span>{t("FINALE")}</span></div><p>{t("Play the game first!")}</p>
        <button className="pixel-btn" onClick={() => navigate("/")}>{t("GO TO JOIN")}</button></div></section>
    );
  }

  const v = view(gs);
  const score = ui.lastReport?.final || E.finalScore(gs);
  const reached = (v.net_worth || 0) >= (ui.goal || Infinity);
  const history = v.history || [];
  const peak = Math.max(1, ...history.map((entry) => Math.abs(entry.net_worth || 0)));
  const currentRun = runHistory.find((run) => String(run.id).endsWith(String(gs.seed))) || runHistory[0];
  const pastRuns = runHistory.filter((run) => run.id !== currentRun?.id);
  const best = [...pastRuns].sort((a, b) => (b.net_worth || 0) - (a.net_worth || 0))[0];
  const last = pastRuns[0];
  const compare = [
    { label: t("THIS RUN"), value: v.net_worth },
    { label: t("YOUR BEST"), value: best?.net_worth ?? 0 },
    { label: t("LAST RUN"), value: last?.net_worth ?? 0 },
  ];
  const compareMax = Math.max(1, ...compare.map((entry) => Math.abs(entry.value)));
  const savedScores = currentRun?.scores || [score.composite, score.happiness, 0, score.scam_accuracy || 0, score.happiness];
  const finaleIndex = Math.max(0, Math.min(FINALE_SCAMS.length, Number(ui.finaleScamIndex) || 0));
  const finalFlags = gs.flags || [];
  const badges = [
    { label: "FIRST EMERGENCY FUND", earned: finalFlags.includes("has_emergency_fund") },
    { label: "SCAM SPOTTER", earned: (Number(gs.scam_stats?.correct) || 0) + (Number(ui.finaleScamsSpotted) || 0) >= 3 },
    { label: "DEBT FREE", earned: (gs.loans || []).every((loan) => Number(loan.balance || 0) <= 0) },
  ];

  if (gs.phase === "finished" && finaleIndex < FINALE_SCAMS.length) {
    return <section className={`report-page lang-${language.toLowerCase()}`}>
      <div className="finale-intro"><Anna size={5} /><h1>{t("MR. LUCKY'S LAST CHALLENGE")}</h1></div>
      <FinaleChallenge
        key={FINALE_SCAMS[finaleIndex].id}
        scam={FINALE_SCAMS[finaleIndex]}
        index={finaleIndex}
        onComplete={(correct, isScam) => { recordFinaleAnswer(correct, isScam); }}
      />
    </section>;
  }

  if (gs.phase === "finished" && !ui.finalQuizComplete) {
    return <KnowledgeCheck final onComplete={finishFinaleQuiz} />;
  }

  const defeat = story.characters?.mrLucky?.lines?.defeat || [];
  return (
    <section className={`report-page lang-${language.toLowerCase()}${reached ? " goal-reached" : ""}`}>
      {reached && <div className="confetti finale-confetti" aria-hidden="true">{Array.from({ length: 28 }, (_, i) => <span key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 7) * 0.18}s` }} />)}</div>}
      <div className="pixel-window report-card pop-in">
        <div className="window-title"><span>{gs.phase === "finished" ? t("QUEST COMPLETE!") : `${t("SO FAR: YEAR")} ${gs.year}`}</span></div>
        <div className="modal-body center">
          <div className="finale-cast"><Anna size={5} />{Number(ui.finaleScamsSpotted) > 0 && <span className="defeated"><MrLucky size={4} /></span>}</div>
          <p className="intro-text">{reached ? `${t("You beat your goal!")} ${rupees(ui.goal)}` : `${t("Goal")} ${rupees(ui.goal)}: ${t("you reached")} ${rupees(v.net_worth)}.`}</p>
          {Number(ui.finaleScamsSpotted) > 0 && defeat.length > 0 && <p className="boss-line">{t("Mr. Lucky")}: “{tr(defeat.join(" "))}”</p>}
          <div className="networth-bars" aria-label={t("Net worth by year")}>
            {history.map((entry) => (
              <span key={entry.year} title={`${t("Year")} ${entry.year}: ${rupees(entry.net_worth)}`} className={entry.net_worth >= 0 ? "up" : "down"}
                style={{ height: `${Math.max(4, (Math.abs(entry.net_worth) / peak) * 100)}%` }} />
            ))}
          </div>
          <h2 className="section-head">{t("THIS RUN VS BEST VS LAST")}</h2>
          <div className="run-comparison">
            {compare.map((entry) => (
              <div className="compare-row" key={entry.label}>
                <span>{entry.label}</span>
                <span className="compare-track"><i style={{ width: `${Math.max(2, Math.abs(entry.value) / compareMax * 100)}%` }} /></span>
                <b>{rupees(entry.value)}</b>
              </div>
            ))}
          </div>
          <h2 className="section-head">{t("FIVE MONEY SKILLS")}</h2>
          <div className="final-score-bars">
            {SCORE_LABELS.map((label, index) => {
              const value = Math.max(0, Math.min(100, Math.round(Number(savedScores[index]) || 0)));
              return <div className="final-score-row" key={label}>
                <span>{t(label)}</span><span className="final-score-track"><i style={{ width: `${value}%` }} /></span><b>{value}</b>
              </div>;
            })}
          </div>
          {preQuizScore != null && postQuizScore != null && (
            <p className="quiz-improvement">{t("You improved from")} {preQuizScore}/5 {t("to")} {postQuizScore}/5.</p>
          )}
          <div className="final-badges">{badges.map((badge) => <Achievement key={badge.label} {...badge} />)}</div>
          <div className="report-stats">
            <span>{t("FINAL SCORE")}<b>{score.composite}</b></span>
            <span>{t("NET WORTH")}<b>{rupees(score.net_worth)}</b></span>
            <span>{t("HAPPINESS")}<b>{Math.round(score.happiness)}</b></span>
            <span>{t("SCAM ACCURACY")}<b>{score.scam_accuracy == null ? "-" : `${score.scam_accuracy}%`}</b></span>
            <span>{t("REWINDS")}<b>{score.rewinds_used ?? 0}</b></span>
          </div>
          <p className="plan-sub small">{t("Score = 60% net worth")} ({rupees(E.NET_WORTH_TARGET)}) + 40% {t("happiness")}.</p>
          <button className="pixel-btn submit-btn start-btn" onClick={() => { newGame(); navigate("/"); }}>{t("PLAY AGAIN")} ▸</button>
        </div>
      </div>
    </section>
  );
}
