import { useNavigate } from "react-router-dom";
import { t, tr, useGameStore } from "../store.js";
import { rupees } from "./meters.jsx";

export const titleFromId = (id = "") => id.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

// Effect tags for a backend choice: {wallet, savings, happiness, credit_score, market_shock, sell_market, income_pct}.
function effectTags(effects = {}, priceIndex = 1) {
  const tags = [];
  const wallet = (Number(effects.wallet) || 0) * priceIndex;
  const savings = (Number(effects.savings) || 0) * priceIndex;
  if (wallet < 0) tags.push({ text: `-${rupees(-wallet)}`, kind: "loss" });
  if (wallet > 0) tags.push({ text: `+${rupees(wallet)}`, kind: "gain" });
  if (savings < 0) tags.push({ text: `-${rupees(-savings)} ${t("savings")}`, kind: "loss" });
  if (savings > 0) tags.push({ text: `+${rupees(savings)} ${t("saved")}`, kind: "gain" });
  if (effects.happiness) tags.push({ text: `${effects.happiness > 0 ? "+" : ""}${effects.happiness} ♥`, kind: effects.happiness > 0 ? "gain" : "loss" });
  if (effects.credit_score) tags.push({ text: `${effects.credit_score > 0 ? "+" : ""}${effects.credit_score} ${t("credit")}`, kind: effects.credit_score > 0 ? "gain" : "loss" });
  if (effects.market_shock) tags.push({ text: `${t("market")} ${effects.market_shock}%`, kind: "loss" });
  if (effects.sell_market) tags.push({ text: t("sell all funds"), kind: "want" });
  if (effects.income_pct) tags.push({ text: `${t("income")} ${effects.income_pct > 0 ? "+" : ""}${effects.income_pct}%`, kind: effects.income_pct > 0 ? "gain" : "loss" });
  if (!tags.length) tags.push({ text: t("NO COST"), kind: "need" });
  return tags;
}

export default function EventModal() {
  const navigate = useNavigate();
  const gs = useGameStore((store) => store.gs);
  const modal = useGameStore((store) => store.ui.modal);
  const busy = useGameStore((store) => store.busy);
  const chooseEvent = useGameStore((store) => store.chooseEvent);
  const payEmergency = useGameStore((store) => store.payEmergency);
  const closeModal = useGameStore((store) => store.closeModal);
  const language = useGameStore((store) => store.language);
  const event = modal?.event;
  const outcome = modal?.outcome;
  if (!event) return null;

  const priceIndex = gs?.price_index ?? 1;
  const flags = gs?.flags || [];
  const isEmergency = event.type === "emergency";
  const gross = Math.round((Number(event.cost) || 0) * priceIndex);
  const cover = Math.max(0, ...Object.entries(event.covered_by || {}).filter(([flag]) => flags.includes(flag)).map(([, frac]) => frac));
  const net = Math.round(gross * (1 - cover));
  const reel = outcome?.unlocks_reel || event.unlocks_reel;

  return (
    <div className={`modal-scrim lang-${language.toLowerCase()}`} role="dialog" aria-modal="true" aria-labelledby="event-title">
      <div className={`pixel-window modal-window event-card pop-in${isEmergency ? " emergency" : ""}`}>
        <div className="window-title"><span id="event-title">{isEmergency ? t("EMERGENCY!") : t(titleFromId(event.id).toUpperCase())}</span></div>
        <div className="modal-body">
          <div className="event-banner" aria-hidden="true"><span>{isEmergency ? "+" : "!"}</span></div>
          <p className="modal-text">{tr(event.text_i18n || event.text)}</p>

          {!outcome && !isEmergency && (
            <div className="choice-list">
              {(event.choices || []).map((choice, index) => {
                const blocked = choice.requires_flag && !flags.includes(choice.requires_flag);
                return (
                  <button key={choice.label} className="pixel-btn choice-btn" disabled={busy || blocked} onClick={() => chooseEvent(index)}>
                    <span>{tr(choice.label_i18n || choice.label)}</span>
                    <span className="tag-row">
                      {blocked ? <span className="tag lock">🔒 {t("Needs")} {t(choice.requires_flag.replace(/_/g, " "))}</span>
                        : effectTags(choice.effects, priceIndex).map((tag) => <span key={tag.text} className={`tag ${tag.kind}`}>{tag.text}</span>)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {!outcome && isEmergency && (
            <>
              <ul className="bill-list">
                <li><span>{t("Bill")}</span><b className="loss-text">{rupees(gross)}</b></li>
                <li><span>{t("Insurance cover")}</span><b className="gain-text">{cover ? `-${Math.round(cover * 100)}%` : t("none")}</b></li>
                <li className="total-row loss"><span>{t("YOU PAY")}</span><b>{rupees(net)}</b></li>
              </ul>
              <p className="place-hint">{t("Paid from savings first, then wallet, then a loan at 24%+.")}</p>
              <button className="pixel-btn submit-btn danger-btn" disabled={busy} onClick={payEmergency}>{t("PAY THE BILL")}</button>
            </>
          )}

          {outcome && (
            <div className="outcome pop-in">
              {isEmergency ? (
                <ul className="bill-list">
                  <li><span>{t("Without cover")}</span><b>{rupees(outcome.cost_without_cover)}</b></li>
                  <li><span>{t("You paid")}</span><b className="loss-text">{rupees(outcome.cost_you_paid)}</b></li>
                  <li><span>{t("From savings / wallet")}</span><b>{rupees(outcome.from_savings)} / {rupees(outcome.from_wallet)}</b></li>
                  {outcome.borrowed > 0 && <li><span>{t("Borrowed (24%+ loan)")}</span><b className="loss-text">{rupees(outcome.borrowed)}</b></li>}
                </ul>
              ) : (
                <p className="modal-text"><b>{t("You chose:")}</b> {tr(event.choices?.[outcome.choiceIndex]?.label_i18n || event.choices?.[outcome.choiceIndex]?.label)}</p>
              )}
              <p className="lesson-box"><b>{t("WHY THIS HAPPENED")}</b><br />
                {isEmergency ? (outcome.borrowed > 0 ? t("No cushion meant borrowing. An emergency fund or insurance would have absorbed this.") : t("Your savings absorbed the shock. That's what an emergency fund is for.")) : tr(outcome.outcome) || t("Every choice has a trade-off.")}
              </p>
              <div className="outcome-actions">
                {reel && <button className="link-btn" onClick={() => { closeModal(); navigate(`/reels?id=${encodeURIComponent(reel)}`); }}>▶ {t("30-sec reel")}</button>}
                <button className="pixel-btn start-btn" onClick={closeModal}>{t("CONTINUE")} ▸</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
