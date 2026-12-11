import { debtTotal, invested, MAX_YEAR, t, useGameStore, view } from "../store.js";

export const rupees = (value) => {
  const amount = Math.round(Number(value) || 0);
  return `${amount < 0 ? "-" : ""}₹${Math.abs(amount).toLocaleString("en-IN")}`;
};
export const signedRupees = (value) => `${Number(value) > 0 ? "+" : ""}${rupees(value)}`;

function Floats({ target }) {
  const floats = useGameStore((store) => store.floats).filter((item) => item.target === target);
  return (
    <span className="float-layer" aria-live="polite">
      {floats.map((item) => (
        <span key={item.id} className={`float-label ${item.delta > 0 ? "gain" : "loss"}`}>
          {signedRupees(item.delta)}
        </span>
      ))}
    </span>
  );
}

export function Hearts({ value = 0 }) {
  const filled = Math.max(0, Math.min(5, Math.round((Number(value) || 0) / 20)));
  return (
    <span className="hud-hearts" aria-label={`${t("Happiness")} ${Math.round(value)} ${t("out of 100")}`}>
      {Array.from({ length: 5 }, (_, index) => (
        <span key={index} className={index < filled ? "heart" : "heart empty-heart"}>♥</span>
      ))}
    </span>
  );
}

function Bar({ label, value = 0, max = 100, min = 0, kind, text }) {
  const width = Math.max(0, Math.min(100, ((Number(value) - min) / (max - min)) * 100));
  return (
    <div className={`hud-bar ${kind}`} aria-label={`${label} ${text ?? Math.round(value)}`}>
      <span className="hud-bar-label">{label} {text ?? Math.round(value)}</span>
      <span className="hud-bar-track"><span className="hud-bar-fill" style={{ width: `${width}%` }} /></span>
    </div>
  );
}

export default function Meters() {
  const gs = useGameStore((store) => store.gs);
  const mode = useGameStore((store) => store.mode);
  const language = useGameStore((store) => store.language);
  const v = view(gs);
  if (!v) return null;

  const isTutorial = v.phase === "tutorial";
  const savings = (v.savings_balance ?? 0) + invested(v);
  const debt = debtTotal(v);
  const happiness = Number.isFinite(Number(v.happiness)) ? Number(v.happiness) : 70;
  const stress = Number.isFinite(Number(gs.stress)) ? Number(gs.stress) : Math.max(0, 100 - happiness);

  return (
    <div className={`hud pixel-window lang-${language.toLowerCase()}`} role="status">
      <div className="hud-row hud-top">
        <span className="hud-month">
          {isTutorial ? t("MONTH 1") : `${t("YEAR")} ${v.year}/${MAX_YEAR}`}
          <small>{v.stage?.name ? t(v.stage.name) : ""}</small>
        </span>
        <span className={`mode-pill ${mode}`}>{mode === "online" ? `● ${t("SERVER")}` : `○ ${t("OFFLINE")}`}</span>
      </div>
      <div className="hud-row hud-money">
        <span className="hud-stat">{t("WALLET")}<b>{rupees(v.wallet)}</b><Floats target="wallet" /></span>
        <span className="hud-stat">{t("SAVED + INVESTED")}<b>{rupees(savings)}</b><Floats target="savings" /></span>
        <span className="hud-stat networth">{t("NET WORTH")}<b>{rupees(v.net_worth)}</b></span>
      </div>
      <div className="hud-row hud-feel">
        <span className="happiness-readout"><b>{t("HAPPY")}</b><Hearts value={happiness} /></span>
        <Bar label={t("STRESS")} value={stress} kind="stress" />
        {debt > 0 ? <span className="hud-debt">{t("DEBT")} {rupees(debt)}</span> : null}
      </div>
    </div>
  );
}
