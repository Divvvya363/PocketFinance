import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { t, tr, useGameStore } from "../store.js";

const TOPICS = ["all", "budgeting", "saving", "interest", "investing", "borrowing", "safety", "scams"];

function ReelCard({ reel, index, total, liked, saved, onLike, onSave, onAnswer, onView, onGo }) {
  const [answer, setAnswer] = useState(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const quiz = reel.quiz || {};

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return undefined;
    const card = document.getElementById(`reel-${reel.id}`);
    if (!card) return undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && entry.intersectionRatio >= 0.65) {
        observer.disconnect();
        onView(reel.id);
      }
    }, { root: card.closest(".reel-feed"), threshold: [0.65] });
    observer.observe(card);
    return () => observer.disconnect();
  }, [onView, reel.id]);

  async function selectAnswer(optionIndex) {
    if (answer !== null || busy) return;
    setAnswer(optionIndex);
    setBusy(true);
    try {
      const result = await onAnswer(reel.id, optionIndex);
      setFeedback(result);
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className={`reel-card reel-topic-${reel.topic}`} id={`reel-${reel.id}`} data-reel-index={index}>
      <div className="reel-copy">
        <span className="reel-topic-chip">{t(reel.topic?.toUpperCase() || "MONEY")}</span>
        <h1>{tr(reel.hook) || t("A tiny money lesson")}</h1>
        <section className="reel-beat"><b>{t("THE IDEA")}</b><p>{tr(reel.concept)}</p></section>
        <section className="reel-beat"><b>{t("FOR EXAMPLE")}</b><p>{tr(reel.example)}</p></section>
        <section className="reel-beat reel-takeaway"><b>{t("TAKE THIS WITH YOU")}</b><p>{tr(reel.takeaway)}</p></section>
        {Array.isArray(reel.unlocks) && reel.unlocks.length > 0 && <p className="reel-unlock">{t("QUIZ UNLOCK")}: {reel.unlocks.join(" · ").toUpperCase()}</p>}
        <div className="reel-quiz">
          <b>{tr(quiz.q) || t("Quick check")}</b>
          <div className="reel-options">
            {(quiz.options || []).map((option, optionIndex) => (
              <button key={`${reel.id}-${optionIndex}`} className={`pixel-btn reel-option${answer === optionIndex ? " chosen" : ""}`}
                disabled={answer !== null || busy} onClick={() => selectAnswer(optionIndex)}>
                {tr(option)}
              </button>
            ))}
          </div>
          {feedback && <p className={`reel-feedback ${feedback.correct ? "gain-text" : "loss-text"}`}>
            {feedback.correct ? t("CORRECT!") : t("TRY AGAIN NEXT TIME.")}
            {feedback.correct && feedback.streak > 1 ? ` · ${feedback.streak} ${t("in a row")}` : ""}
            {feedback.correct && reel.unlocks?.length ? ` · ${t("UNLOCKED EARLY!")}` : ""}
          </p>}
        </div>
      </div>
      <div className="reel-nav">
        <button className="pixel-btn" disabled={index === 0} onClick={() => onGo(index - 1)}>▲ {t("PREVIOUS")}</button>
        <span className="reel-count">{index + 1} / {total}</span>
        <button className="pixel-btn" onClick={() => onGo(index + 1)}>{index + 1 < total ? `${t("NEXT")} ▼` : `${t("DONE")} ▼`}</button>
      </div>
      <div className="reel-actions">
        <button className={`pixel-btn${liked ? " active" : ""}`} onClick={() => onLike(reel.id)} aria-pressed={liked}>{liked ? `♥ ${t("LIKED")}` : `♡ ${t("LIKE")}`}</button>
        <button className={`pixel-btn${saved ? " active" : ""}`} onClick={() => onSave(reel.id)} aria-pressed={saved}>{saved ? `★ ${t("SAVED")}` : `☆ ${t("SAVE")}`}</button>
      </div>
    </article>
  );
}

export default function Reels() {
  const location = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const loadReels = useGameStore((store) => store.loadReels);
  const answerReel = useGameStore((store) => store.answerReel);
  const unlockViaReel = useGameStore((store) => store.unlockViaReel);
  const toggleReel = useGameStore((store) => store.toggleReel);
  const continueSavedGame = useGameStore((store) => store.continueSavedGame);
  const setError = useGameStore((store) => store.setError);
  const ui = useGameStore((store) => store.ui);
  const language = useGameStore((store) => store.language);
  const [reels, setReels] = useState([]);
  const [topic, setTopic] = useState("all");
  const feedRef = useRef(null);
  const requestedId = params.get("id");

  useEffect(() => {
    let active = true;
    loadReels().then((items) => { if (active) setReels(Array.isArray(items) ? items : []); })
      .catch((error) => { if (active) setError(error); });
    return () => { active = false; };
  }, [loadReels, setError]);

  const topics = useMemo(() => TOPICS.filter((item) => item === "all" || reels.some((reel) => reel.topic === item)), [reels]);
  const filtered = topic === "all" ? reels : reels.filter((reel) => reel.topic === topic);

  useEffect(() => {
    if (!requestedId || !filtered.length) return;
    const target = document.getElementById(`reel-${requestedId}`);
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [requestedId, filtered]);

  async function answer(id, answerIndex) {
    try {
      return await answerReel({ id, answer: answerIndex });
    } catch (error) {
      setError(error);
      return { correct: false, streak: 0 };
    }
  }

  // One reel at a time: scroll the feed so reel `target` starts at the top (index past the end = "caught up").
  function goTo(target) {
    const feed = feedRef.current;
    if (!feed) return;
    const cards = feed.querySelectorAll(".reel-card, .reels-end");
    const node = cards[Math.max(0, Math.min(target, cards.length - 1))];
    if (node) feed.scrollTo({ top: node.offsetTop, behavior: "smooth" });
  }

  function backToGame() {
    const destination = continueSavedGame() || location.state?.from || "/map";
    navigate(destination, { replace: true });
  }

  return (
    <section className={`reels-page lang-${language.toLowerCase()}`}>
      <div className="reel-header">
        <h1>{t("PIXEL LESSONS")}</h1>
        <button className="pixel-btn lime-btn" onClick={backToGame}>← {t("BACK TO GAME")}</button>
      </div>
      <div className="topic-chips" aria-label={t("Filter lessons")}>
        {topics.map((item) => <button key={item} className={`pixel-btn topic-chip${topic === item ? " active" : ""}`} onClick={() => setTopic(item)}>
          {t(item.toUpperCase())}
        </button>)}
      </div>
      {filtered.length ? (
        <div className="reel-feed" ref={feedRef}>
          {filtered.map((reel, index) => (
            <ReelCard key={reel.id} reel={reel} index={index} total={filtered.length} onGo={goTo}
              liked={(ui.likedReels || []).includes(reel.id)} saved={(ui.savedReels || []).includes(reel.id)}
              onLike={(id) => toggleReel(id, "likedReels")} onSave={(id) => toggleReel(id, "savedReels")}
              onAnswer={answer} onView={unlockViaReel} />
          ))}
          <div className="reels-end pixel-window">
            <div className="window-title"><span>{t("YOU'RE ALL CAUGHT UP")}</span></div>
            <div className="modal-body center">
              <p className="intro-text">{t("YOU'RE ALL CAUGHT UP")}</p>
              <button className="pixel-btn start-btn" onClick={backToGame}>{t("BACK TO GAME")} ▸</button>
            </div>
          </div>
        </div>
      ) : <div className="pixel-window placeholder-window"><p>{t("Loading your lessons…")}</p></div>}
    </section>
  );
}
