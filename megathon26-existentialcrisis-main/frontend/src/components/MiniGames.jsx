import { useState } from "react";
import story from "../content/story.json";
import { rupees } from "./meters.jsx";
import { t, tr } from "../store.js";

const GAMES = story.miniGames || {};

// (a) Need / Want / It depends sorter
export function NeedWantSorter({ onFinish }) {
  const items = GAMES.sorter?.items || [];
  const [index, setIndex] = useState(0);
  const [feedback, setFeedback] = useState(null);
  const item = items[index];

  function pick(answer) {
    const right = answer === item.answer;
    setFeedback({ right, text: tr(item.why) || `${tr(item.label)} ${t("is a")} ${t(item.answer === "depends" ? "depends" : item.answer)}.` });
  }
  function next() {
    setFeedback(null);
    if (index + 1 < items.length) setIndex(index + 1);
    else onFinish();
  }
  if (!item) return <p>{t("No items to sort.")}</p>;

  return (
    <div className="mini-game">
      <p className="mini-progress">{t("Item")} {index + 1}/{items.length}</p>
      <div className="sort-card pop-in" key={index}>{tr(item.label)}</div>
      {!feedback ? (
        <div className="sort-buttons">
          <button className="pixel-btn" onClick={() => pick("need")}>{t("NEED")}</button>
          <button className="pixel-btn want-btn" onClick={() => pick("want")}>{t("WANT")}</button>
          <button className="pixel-btn depends-btn" onClick={() => pick("depends")}>{t("IT DEPENDS")}</button>
        </div>
      ) : (
        <div className="pop-in">
          <p className={`verdict ${feedback.right ? "gain" : "loss"}`}>{feedback.right ? t("RIGHT!") : t("HMM, NOT QUITE")}</p>
          <p className="mini-why">{feedback.text}</p>
          <button className="pixel-btn submit-btn" onClick={next}>{index + 1 < items.length ? `${t("NEXT")} ▸` : `${t("FINISH")} ▸`}</button>
        </div>
      )}
    </div>
  );
}

export function UnitPriceShelf({ onFinish }) {
  const [offers] = useState(() => {
    const variation = () => Math.floor(Math.random() * 5) * 2;
    return [
      { id: "small", grams: 250, price: 48 + variation() },
      { id: "medium", grams: 500, price: 85 + variation() },
      { id: "large", grams: 1000, price: 180 + variation() },
    ];
  });
  const [picked, setPicked] = useState(null);
  const best = offers.reduce((winner, offer) => offer.price / offer.grams < winner.price / winner.grams ? offer : winner);
  const selected = offers.find((offer) => offer.id === picked);

  function choose(id) {
    if (picked) return;
    setPicked(id);
  }

  return (
    <div className="mini-game">
      <p className="mini-progress">{t("SMART SHOPPER")} · {t("COMPARE COST PER 100 G")}</p>
      <div className="shopper-offers">
        {offers.map((offer) => (
          <button key={offer.id} className={`pixel-btn shopper-offer${picked ? (offer.id === best.id ? " best" : " worse") : ""}`} onClick={() => choose(offer.id)} disabled={Boolean(picked)}>
            <b>{offer.grams} g {t("PACK")}</b>
            <span>{rupees(offer.price)}</span>
            {picked && <small>{t("COST PER 100 G")}: {rupees((offer.price / offer.grams) * 100)}</small>}
          </button>
        ))}
      </div>
      {picked && (
        <div className="pop-in">
          <p className={`verdict ${picked === best.id ? "gain" : "loss"}`}>{picked === best.id ? t("LOWEST COST PER 100 G!") : `${t("BEST VALUE")}: ${best.grams} g`}</p>
          <p className="mini-why">{t("The lowest price per 100 g is")} {rupees((best.price / best.grams) * 100)}. {t("A larger pack is not always the best value; compare the same quantity.")}</p>
          <button className="pixel-btn submit-btn" onClick={onFinish}>{t("FINISH")} ▸</button>
        </div>
      )}
    </div>
  );
}

// (c) Simple vs compound interest: two stepped lines
export function InterestSlider({ onFinish }) {
  const [principal, setPrincipal] = useState(5000);
  const [rate, setRate] = useState(8);
  const [years, setYears] = useState(10);
  const [moved, setMoved] = useState(false);
  const simple = (y) => principal * (1 + (rate / 100) * y);
  const compound = (y) => principal * (1 + rate / 100) ** y;
  const max = compound(years);
  const W = 120;
  const H = 60;
  const pt = (fn, y) => `${(y / years) * W},${H - (fn(y) / max) * (H - 4)}`;
  const line = (fn) => Array.from({ length: years + 1 }, (_, y) => pt(fn, y)).join(" ");
  const slider = (label, value, setter, min, maxV, step = 1) => (
    <label className="mini-slider">{t(label)} <b>{label === "Rate" ? `${value}%` : label === "Years" ? value : rupees(value)}</b>
      <input type="range" className="pixel-range" min={min} max={maxV} step={step} value={value}
        onChange={(event) => { setter(Number(event.target.value)); setMoved(true); }} />
    </label>
  );

  return (
    <div className="mini-game">
      <svg className="interest-chart" viewBox={`-2 -2 ${W + 4} ${H + 4}`} shapeRendering="crispEdges" role="img"
        aria-label={`${t("After")} ${years} ${t("years")}: ${t("simple")} ${rupees(simple(years))}, ${t("compound")} ${rupees(compound(years))}`}>
        <rect x="-2" y="-2" width={W + 4} height={H + 4} fill="#fffdf5" />
        <polyline points={line(simple)} fill="none" stroke="#5a78e8" strokeWidth="2" />
        <polyline points={line(compound)} fill="none" stroke="#ff6fa5" strokeWidth="2" />
      </svg>
      <p className="mini-legend"><span className="sw blue" /> {t("Simple")} {rupees(simple(years))} <span className="sw pink" /> {t("Compound")} {rupees(compound(years))}</p>
      {slider("Amount", principal, setPrincipal, 1000, 20000, 500)}
      {slider("Rate", rate, setRate, 1, 15)}
      {slider("Years", years, setYears, 1, 25)}
      <p className="mini-why">{t("Compound earns interest on interest:")} +{rupees(compound(years) - simple(years))} {t("extra here.")}</p>
      <button className="pixel-btn submit-btn" disabled={!moved} onClick={onFinish}>{moved ? `${t("GOT IT")} ▸` : t("MOVE A SLIDER FIRST")}</button>
    </div>
  );
}

const COMPONENTS = { sorter: NeedWantSorter, shelf: UnitPriceShelf, interest: InterestSlider };
export const miniGameFor = (placeId) => Object.keys(GAMES).find((id) => GAMES[id]?.place === placeId) || null;

export default function MiniGameModal({ gameId, onClose }) {
  const [done, setDone] = useState(false);
  const Game = COMPONENTS[gameId];
  const meta = GAMES[gameId] || {};

  return (
    <div className="modal-scrim">
      <div className="pixel-window modal-window pop-in" role="dialog" aria-modal="true" aria-labelledby="mini-title">
        <div className="window-title"><span id="mini-title">🎮 {t(meta.title || "MINI-GAME").toUpperCase()}</span></div>
        <div className="modal-body">
          {!Game ? <p>{t("Coming soon.")}</p> : !done ? <Game onFinish={() => setDone(true)} /> : (
            <div className="center pop-in">
              <p className="verdict gain">{t("PRACTICE COMPLETE!")}</p>
              <p className="mini-why">{t("Smart choices start with a pause, a comparison, and a plan.")}</p>
            </div>
          )}
          <button className="pixel-btn close-btn" onClick={onClose}>{done ? t("DONE") : t("CLOSE")}</button>
        </div>
      </div>
    </div>
  );
}
