import { useState } from "react";
import { useNavigate } from "react-router-dom";
import story from "../content/story.json";
import { t, tr, useGameStore } from "../store.js";
import KnowledgeCheck from "../components/KnowledgeCheck.jsx";
import {
  Anna, AutoRickshaw, Billboard, Bunny, SewingMachine, ShopFront, Sunflower,
} from "../components/Sprites.jsx";
import { rupees } from "../components/meters.jsx";

const LANGUAGES = [
  { value: "EN", label: "EN" },
  { value: "HI", label: "हिन्दी" },
  { value: "TE", label: "తెలుగు" },
];
// Income choices match backend PROFILES (game_engine.py). Bars sketch six months of income.
const PERSONAS = [
  { value: "volatile_low", label: "VOLATILE, LOWER INCOME", pattern: "Big swings month to month, a little less on average", bars: [55, 25, 62, 35, 50, 20] },
  { value: "volatile_high", label: "VOLATILE, HIGHER INCOME", pattern: "Big swings month to month, a little more on average", bars: [70, 35, 82, 45, 66, 30] },
  { value: "steady_low", label: "STEADY, LOWER INCOME", pattern: "About the same every month, a little less", bars: [50, 52, 49, 51, 50, 52] },
  { value: "steady_comfortable", label: "STEADY, COMFORTABLE INCOME", pattern: "About the same every month, a little more", bars: [62, 63, 61, 64, 62, 63] },
];

function IncomePattern({ bars, size = "small" }) {
  return (
    <span className={`income-pattern ${size}`} aria-hidden="true">
      {bars.map((height, index) => <span key={index} style={{ height: `${height}%` }} />)}
    </span>
  );
}

function JoinScene() {
  return (
    <div className="join-scene" aria-hidden="true">
      <span className="pixel-cloud scene-cloud c1" />
      <span className="pixel-cloud scene-cloud c2" />
      <span className="pixel-cloud scene-cloud c3" />
      <div className="scene-item shop"><ShopFront size={104} /></div>
      <div className="scene-item billboard"><Billboard text={t("SAVE FIRST!")} size={96} /></div>
      <div className="scene-item flower f1"><Sunflower size={4} /></div>
      <div className="scene-item flower f2"><Sunflower size={3} /></div>
      <div className="scene-item bunny"><Bunny size={4} /></div>
    </div>
  );
}

function IntroArt({ id, persona }) {
  if (id === "family") {
    return (
      <div className="intro-art">
        <AutoRickshaw size={4} />
        <SewingMachine size={4} />
        <div className="income-bars" aria-label={t("Income changes every month")}>
          {[60, 30, 70, 40, 65, 35].map((height, index) => (
            <span key={index} style={{ height: `${height}%` }} className={height > 50 ? "good" : "thin"} />
          ))}
        </div>
      </div>
    );
  }
  if (id === "goal") {
    return <div className="intro-art"><span className="goal-heart">♥</span><span className="intro-plus">12</span><span className="goal-rupee">₹</span></div>;
  }
  const chosen = PERSONAS.find((option) => option.value === persona) || PERSONAS[0];
  return (
    <div className="intro-art">
      <IncomePattern bars={chosen.bars} size="large" />
      <div className="anna-wave"><Anna size={5} /></div>
    </div>
  );
}

export default function Join() {
  const navigate = useNavigate();
  const join = useGameStore((store) => store.join);
  const start = useGameStore((store) => store.start);
  const startOnline = useGameStore((store) => store.startOnline);
  const startOffline = useGameStore((store) => store.startOffline);
  const savedGame = useGameStore((store) => store.gs);
  const continueSavedGame = useGameStore((store) => store.continueSavedGame);
  const newGame = useGameStore((store) => store.newGame);
  const offlineForced = useGameStore((store) => store.offlineForced);
  const [showResume, setShowResume] = useState(Boolean(savedGame));
  const [player, setPlayer] = useState(null);
  const [joinFailed, setJoinFailed] = useState(false);
  const setError = useGameStore((store) => store.setError);
  const loadLanguage = useGameStore((store) => store.loadLanguage);
  const activeLanguage = useGameStore((store) => store.language);
  const preQuizScore = useGameStore((store) => store.preQuizScore);
  const savePreQuizScore = useGameStore((store) => store.savePreQuizScore);
  const [form, setForm] = useState(() => ({
    nickname: "",
    persona: "volatile_low",
    language: useGameStore.getState().language,
  }));
  const [step, setStep] = useState("form");
  const [panel, setPanel] = useState(0);
  const [goal, setGoal] = useState(story.meta?.goalOptions?.[0] ?? 15000);
  const [goalKind, setGoalKind] = useState("two_wheeler");
  const [loading, setLoading] = useState(false);

  const intro = story.intro || [];
  const goals = story.meta?.goalOptions || [15000, 30000, 50000];
  const emergencyFund = 33_000;
  const goalNames = { two_wheeler: "TWO_WHEELER", home_repair: "HOME_REPAIR", family_function: "FAMILY_FUNCTION" };

  async function handleStart(event) {
    event.preventDefault();
    if (form.nickname.trim().length < 2) {
      setError(t("Enter a nickname (2+ letters)."));
      return;
    }
    if (offlineForced) {
      setPlayer(null);
      setPanel(0);
      setStep("intro");
      return;
    }
    setLoading(true);
    try {
      const joined = await join({ ...form, persona: form.persona });
      await start();
      setPlayer(joined);
      setJoinFailed(false);
      setPanel(0);
      setStep("intro");
    } catch (joinError) {
      setError(joinError);
      setJoinFailed(true);
    } finally {
      setLoading(false);
    }
  }

  function playOffline() {
    if (form.nickname.trim().length < 2) { setError(t("Enter a nickname (2+ letters).")); return; }
    setPlayer(null);
    setPanel(0);
    setStep("intro");
  }

  function beginQuest() {
    const target = { name: t(goalNames[goalKind]), amount: goal, emergencyFund };
    if (player) startOnline(player, { persona: form.persona, goal: goal + emergencyFund, target });
    else startOffline({ nickname: form.nickname.trim(), persona: form.persona, goal: goal + emergencyFund, target });
    navigate("/plan");
  }

  function finish() {
    if (preQuizScore == null) {
      setStep("quiz");
      return;
    }
    beginQuest();
  }

  return (
    <section className="join-screen" data-language={activeLanguage}>
      <JoinScene />

      {step === "form" && showResume && savedGame && (
        <div className="pixel-window join-window pop-in resume-window">
          <div className="window-title"><span>{t("YOUR QUEST IS SAVED")}</span></div>
          <div className="modal-body">
            <p className="intro-text">{t("PICK UP WHERE YOU LEFT OFF")}</p>
            <button className="pixel-btn submit-btn start-btn" onClick={() => {
              const destination = continueSavedGame();
              if (destination) navigate(destination);
            }}>{t("CONTINUE")} ▸</button>
            <button className="pixel-btn submit-btn" onClick={() => { newGame(); setForm({ ...form, nickname: "" }); setShowResume(false); }}>{t("NEW GAME")}</button>
          </div>
        </div>
      )}
      {step === "form" && !showResume && (
        <div className="pixel-window join-window pop-in">
          <div className="window-title"><span>{t("WAKE UP TITLE")}</span></div>
          <form onSubmit={handleStart}>
            <label>{t("NICKNAME")}
              <input maxLength={24} value={form.nickname} onChange={(event) => setForm({ ...form, nickname: event.target.value })} placeholder={t("Pixel pal")} />
            </label>
            <div className="field-label">{t("YOUR INCOME")}</div>
            <div className="option-row persona-row">
              {PERSONAS.map(({ value, label, bars, pattern }) => (
                <button type="button" key={value} aria-pressed={form.persona === value}
                  className={`pixel-btn option-btn persona-btn${form.persona === value ? " active" : ""}`}
                  onClick={() => setForm({ ...form, persona: value })}>
                  <IncomePattern bars={bars} /> {t(label)}<small>{t(pattern)}</small>
                </button>
              ))}
            </div>
            <div className="field-label">{t("LANGUAGE")}</div>
            <div className="option-row">
              {LANGUAGES.map((option) => (
                <button type="button" key={option.value} aria-pressed={form.language === option.value}
                  className={`pixel-btn option-btn lang-option${form.language === option.value ? " active" : ""}`}
                  onClick={() => {
                    setForm({ ...form, language: option.value });
                    loadLanguage(option.value).catch(setError);
                  }}>
                  {option.label}
                </button>
              ))}
            </div>
            <button className="pixel-btn submit-btn start-btn" type="submit" disabled={loading}>{loading ? t("LOADING...") : `${t("START")} ▸`}</button>
            {joinFailed && (
              <button type="button" className="pixel-btn submit-btn" onClick={playOffline}>{t("SERVER DOWN? PLAY OFFLINE")} ▸</button>
            )}
          </form>
        </div>
      )}

      {step === "intro" && intro[panel] && (
        <div className="pixel-window intro-window pop-in" key={panel}>
          <div className="window-title"><span>{tr(intro[panel].title)?.toUpperCase()} · {panel + 1}/{intro.length}</span></div>
          <div className="modal-body">
            <IntroArt id={intro[panel].id} persona={form.persona} />
            <p className={`intro-text${intro[panel].id === "anna" ? " speech" : ""}`}>{tr(intro[panel].text)}</p>
            <button className="pixel-btn submit-btn" onClick={() => (panel + 1 < intro.length ? setPanel(panel + 1) : setStep("goal"))}>
              {panel + 1 < intro.length ? `${t("NEXT")} ▸` : `${t("SET MY GOAL")} ▸`}
            </button>
          </div>
        </div>
      )}

      {step === "intro" && !intro[panel] && (
        <div className="pixel-window intro-window">
          <div className="modal-body"><button className="pixel-btn submit-btn" onClick={() => setStep("goal")}>{t("SET MY GOAL")} ▸</button></div>
        </div>
      )}

      {step === "goal" && (
        <div className="pixel-window intro-window pop-in">
          <div className="window-title"><span>{t("SMART GOAL")}</span></div>
          <div className="modal-body">
            <p className="intro-text">{t("By Year 20, build a three-month emergency fund and save toward one personal goal.")}</p>
            <div className="option-row goal-kinds">
              {Object.entries(goalNames).map(([value, label]) => (
                <button key={value} type="button" aria-pressed={goalKind === value}
                  className={`pixel-btn option-btn${goalKind === value ? " active" : ""}`}
                  onClick={() => setGoalKind(value)}>{t(label)}</button>
              ))}
            </div>
            <div className="option-row">
              {goals.map((amount) => (
                <button key={amount} type="button" aria-pressed={goal === amount}
                  className={`pixel-btn option-btn${goal === amount ? " active" : ""}`} onClick={() => setGoal(amount)}>
                  {rupees(amount)} {t("TARGET")}
                </button>
              ))}
            </div>
            <div className="goal-math">
              <span>{t("YOUR GOAL")}</span>
              <b>{rupees(emergencyFund)} {t("emergency fund")} + {rupees(goal)} {t(goalNames[goalKind])}</b>
              <small>{t("Three months of essentials, plus a target you chose.")}</small>
            </div>
            <button className="pixel-btn submit-btn start-btn" onClick={finish}>{t("START MY QUEST")} ▸</button>
          </div>
        </div>
      )}
      {step === "quiz" && (
        <KnowledgeCheck onComplete={(score) => { savePreQuizScore(score); beginQuest(); }} />
      )}
    </section>
  );
}
