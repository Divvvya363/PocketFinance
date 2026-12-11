import { useEffect, useState } from "react";
import story from "../content/story.json";
import { t, tr, useGameStore } from "../store.js";
import { getStage } from "../engine/gameEngine.js";
import { Anna, BankDidi, MrLucky } from "./Sprites.jsx";
import { rupees } from "./meters.jsx";

const PAUSE_SECONDS = 5;
// Pressure words scammers lean on; highlighted on the result screen.
const FLAG_WORDS = /(urgent|immediately|within 24 hours|blocked|freeze|kyc|otp|pin|click|download|\.apk|link|fee|registration|refundable|pay ₹?[\d,]+|no cibil|no documents|guaranteed|credited in \d+ mins?|contact access|bit\.ly\/\S+|https?:\/\/\S+)/gi;

// Backend scam text looks like "SMS: '...'" or "WhatsApp: '...'". Split the channel from the body.
function parseMessage(text = "") {
  const match = text.match(/^([^:']{2,40}):\s*'?([\s\S]*?)'?$/);
  return match ? { channel: match[1].trim(), body: match[2].trim() } : { channel: t("Message"), body: text };
}

function Highlighted({ text, show }) {
  if (!show) return <>{text}</>;
  return <>{text.split(FLAG_WORDS).map((part, i) => (i % 2 === 1 ? <mark key={i}>{part}</mark> : part))}</>;
}

function PhoneMock({ channel, body, showFlags }) {
  const isCall = /call/i.test(channel);
  return (
    <div className="phone">
      <div className="phone-notch" />
      <div className="phone-status"><span>9:41</span><span>▮▮▮ 4G</span></div>
      {isCall ? (
        <div className="call-screen">
          <span className="caller">{t("Unknown caller")}</span>
          <span className="call-label">{t("incoming call…")}</span>
          <p className="call-transcript">“<Highlighted text={body} show={showFlags} />”</p>
          <div className="call-buttons" aria-hidden="true"><span className="decline">✕</span><span className="accept">✆</span></div>
        </div>
      ) : (
        <div className="msg-screen">
          <div className="msg-header"><b>{t(channel)}</b><small>{t("now")}</small></div>
          <p className="msg-bubble"><Highlighted text={body} show={showFlags} /></p>
        </div>
      )}
    </div>
  );
}

export default function ScamModal() {
  const gs = useGameStore((store) => store.gs);
  const modal = useGameStore((store) => store.ui.modal);
  const busy = useGameStore((store) => store.busy);
  const answerScam = useGameStore((store) => store.answerScam);
  const closeModal = useGameStore((store) => store.closeModal);
  const language = useGameStore((store) => store.language);
  const [tools, setTools] = useState([]);
  const [countdown, setCountdown] = useState(0);
  const [hint, setHint] = useState(null);
  const scam = modal?.scam;
  const outcome = modal?.outcome;

  useEffect(() => {
    if (countdown <= 0) return undefined;
    const id = window.setTimeout(() => setCountdown(countdown - 1), 1000);
    return () => window.clearTimeout(id);
  }, [countdown]);

  if (!scam) return null;
  const { channel, body } = parseMessage(scam.text);
  const stageId = gs ? getStage(gs.year).id : 0;
  const luckyLine = tr((story.characters?.mrLucky?.lines?.[`stage${stageId}`] || [])[0]);
  const helpline = story.helplines?.cyber || "1930";
  const portal = story.helplines?.portal || "cybercrime.gov.in";
  const firstFlag = (scam.red_flags || [])[0];

  function pickTool(tool) {
    if (!tools.includes(tool)) setTools([...tools, tool]);
    if (tool === "pause") { setCountdown(PAUSE_SECONDS); setHint(null); }
    if (tool === "verify") setHint({ who: "verify", text: tr(story.scamTools?.verify) || t("Check on the official app or number.") });
    if (tool === "consult") setHint({ who: "consult", text: `${tr(story.scamTools?.consult) || t("Ask a trusted adult.")}${scam.is_scam && firstFlag ? ` ${t("Anna spots one thing:")} ${firstFlag.toLowerCase()}.` : ""}` });
  }
  const canDecide = tools.length > 0 && countdown === 0;

  return (
    <div className={`modal-scrim lang-${language.toLowerCase()}`} role="dialog" aria-modal="true" aria-labelledby="scam-title">
      <div className="pixel-window modal-window scam-window pop-in">
        <div className="window-title"><span id="scam-title">{t("NEW")} {t(channel).toUpperCase()}</span></div>
        <div className="modal-body">
          {!outcome && luckyLine && (
            <div className="lucky-row"><span className="lucky-avatar"><MrLucky size={4} /></span><p className="lucky-line">“{luckyLine}”</p></div>
          )}
          <PhoneMock channel={t(channel)} body={tr(body)} showFlags={Boolean(outcome)} />

          {!outcome && (
            <>
              <div className="tool-row">
                {[["pause", "⏸ PAUSE"], ["verify", "🔍 VERIFY"], ["consult", "🙋 CONSULT"]].map(([id, label]) => (
                  <button key={id} className={`pixel-btn tool-btn${tools.includes(id) ? " used" : ""}`} disabled={countdown > 0} onClick={() => pickTool(id)}>{t(label)}</button>
                ))}
              </div>
              {countdown > 0 && (
                <div className="breathe pop-in" role="timer" aria-live="polite">
                  <b>{countdown}</b><span>{t("breathe, don't rush")}</span>
                  <span className="breathe-bar"><span style={{ width: `${((PAUSE_SECONDS - countdown) / PAUSE_SECONDS) * 100}%` }} /></span>
                </div>
              )}
              {hint && countdown === 0 && (
                <div className="hint-row pop-in">{hint.who === "consult" ? <Anna size={3} /> : <BankDidi size={3} />}<p>{hint.text}</p></div>
              )}
              {!tools.length && <p className="modal-question">{t("Use a safety move first")}</p>}
              {canDecide && (
                <div className="choice-list two pop-in">
                  <button className="pixel-btn danger-btn" disabled={busy} onClick={() => answerScam(false, tools)}>{t("ACT ON IT")}</button>
                  <button className="pixel-btn" disabled={busy} onClick={() => answerScam(true, tools)}>{t("IGNORE & BLOCK")}</button>
                </div>
              )}
            </>
          )}

          {outcome && (
            <div className="pop-in">
              {outcome.correct ? (
                <div className="result-good">
                  <p className="verdict gain">{outcome.is_scam ? t("SCAM SPOTTED!") : t("CORRECT: IT'S GENUINE, SO ACTING WAS SAFE.")}</p>
                  <div className="tag-row">
                    <span className="tag gain">+2 {t("happiness")}</span>
                    <span className="tag want">🔥 {t("Scam Spotter")} ×{outcome.streak}</span>
                    {outcome.scam_spotter_badge && <span className="tag need">🏅 {t("BADGE")}</span>}
                  </div>
                </div>
              ) : outcome.is_scam ? (
                <div className="result-bad">
                  <p className="verdict loss">{t("YOU GOT SCAMMED")}</p>
                  {outcome.money_lost > 0 && <p className="money-gone"><span>{rupees(outcome.money_lost)}</span> 💸💸💸</p>}
                  <div className="todo-box">
                    <b>{t("WHAT TO DO NOW")}</b>
                    <ul>
                      <li>📞 {t("Call")} <b>{helpline}</b> ({t("cyber fraud helpline")}) {t("right away")}</li>
                      <li>🏦 {t("Ask your bank to block the card/UPI")}</li>
                      <li>🧑‍🤝‍🧑 {t("Tell a trusted adult")}</li>
                      <li>🚫 {t("Block the sender, report on")} {portal}</li>
                    </ul>
                  </div>
                </div>
              ) : (
                <p className="verdict loss">{t("That one was genuine. Ignoring it cost you a real chance (-2 happiness).")}</p>
              )}
              {(outcome.red_flags || []).length > 0 && <ul className="flag-list">{outcome.red_flags.map((flag) => <li key={flag}>🚩 {flag}</li>)}</ul>}
              {outcome.explanation && <p className="lesson-box">💡 {tr(outcome.explanation)}</p>}
              <button className="pixel-btn submit-btn" onClick={closeModal}>{t("CONTINUE")} ▸</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
