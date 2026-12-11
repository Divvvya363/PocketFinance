import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import story from "../content/story.json";
import * as E from "../engine/gameEngine.js";
import { t, useGameStore, view } from "../store.js";
import EventModal from "../components/EventModal.jsx";
import ScamModal from "../components/ScamModal.jsx";
import MiniGameModal, { miniGameFor } from "../components/MiniGames.jsx";
import { BUILDINGS, CHARACTER_SPRITES, FoodTruck, Padlock, Skyline, Sunflower } from "../components/Sprites.jsx";
import { rupees } from "../components/meters.jsx";

const SPOT_GAP = 300;
const SPOT_START = 90;

function SpeechBubble({ bubble, onNext }) {
  const Sprite = CHARACTER_SPRITES[bubble.who];
  return (
    <button className={`speech-bubble pop-in who-${bubble.who}`} onClick={onNext} aria-label={`${t(bubble.name)} ${t("says:")} ${(bubble.lines || []).map((line) => t(line)).join(" ")}. ${t("Tap to continue.")}`}>
      {Sprite && <span className="bubble-sprite"><Sprite size={4} /></span>}
      <span className="bubble-text">
        <b>{t(bubble.name)}</b>
        {(bubble.lines || []).slice(0, 2).map((line) => <span key={line}>{t(line)}</span>)}
        <small>{t("TAP")} ▸</small>
      </span>
    </button>
  );
}

function Store({ gs }) {
  const buyItem = useGameStore((store) => store.buyItem);
  const busy = useGameStore((store) => store.busy);
  const items = E.storeCatalogue(gs);
  const dailyEssentials = (E.ESSENTIALS * (gs.price_index || 1)) / 30;
  return (
    <div className="choice-list">
      {items.map((item) => (
        <button key={item.id} className="pixel-btn choice-btn" disabled={busy || gs.wallet < item.cost} onClick={() => buyItem(item.id)}>
          <span>{t(item.name)}</span>
          <span className="tag-row">
            <span className={`tag ${item.category === "need" ? "need" : "want"}`}>{t(item.category.toUpperCase())}</span>
            {item.happiness > 0 && <span className="tag gain">+{item.happiness} {t("happiness")}</span>}
            <span className="tag loss">-{rupees(item.cost)}</span>
          </span>
          {item.category === "want" && (
            <span className="gave-up-tag">{t("What you gave up:")} {Math.max(1, Math.round(item.cost / dailyEssentials))} {t("day(s) of family groceries and travel")}</span>
          )}
        </button>
      ))}
    </div>
  );
}

function Bank({ gs, ui, onWatchReel }) {
  const deposit = useGameStore((store) => store.deposit);
  const withdraw = useGameStore((store) => store.withdraw);
  const buyInsurance = useGameStore((store) => store.buyInsurance);
  const busy = useGameStore((store) => store.busy);
  const products = E.availableProducts(gs);
  const [productId, setProductId] = useState("savings_account");
  const [amount, setAmount] = useState(1000);
  const [term, setTerm] = useState(1);
  const product = products.find((p) => p.id === productId) || products[0];
  const years = product.kind === "fixed" ? term : 5;
  const preview = amount > 0 ? E.previewDeposit(product.id, Number(amount), years) : null;
  const premium = E.insurancePremium(gs);
  const insured = Boolean(ui.insurance) || (gs.flags || []).includes("health_insurance");

  return (
    <div className="bank-panel">
      <div className="product-grid">
        {products.map((p) => (
          <button key={p.id} className={`product-chip${p.id === product.id ? " active" : ""}${p.unlocked ? "" : " locked"}`}
            disabled={!p.unlocked} onClick={() => { setProductId(p.id); setTerm(p.min_term || 1); }}>
            <b>{t(p.name)}</b>
            <small>{p.unlocked ? `${p.rate}% · ${t("risk")} ${t(p.risk)}` : <><Padlock size={2} /> {t("Year")} {p.unlocks_in_year}</>}</small>
          </button>
        ))}
      </div>
      {products.filter((item) => !item.unlocked).map((item) => {
        const reelId = item.id === "fd" ? "fixed-deposit" : item.id === "index_fund" ? "sip-index-funds" : "long-term-saving";
        return <button key={`watch-${item.id}`} className="pixel-btn watch-unlock" onClick={() => onWatchReel(reelId)}>
          ▶ {t("WATCH REEL TO UNLOCK")} {t(item.name).toUpperCase()} {t("EARLY")}
        </button>;
      })}
      <p className="place-hint">{t(product.teaches)}. {t("Lock:")} {t(product.lock)}.</p>
      <div className="deposit-row">
        <label>{t("AMOUNT")} ₹<input aria-label={t("AMOUNT")} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} /></label>
        {product.kind === "fixed" && product.min_term !== product.max_term && (
          <label>{t("YEARS")}<select aria-label={t("YEARS")} value={term} onChange={(e) => setTerm(Number(e.target.value))}>
            {Array.from({ length: product.max_term - product.min_term + 1 }, (_, i) => product.min_term + i).map((y) => <option key={y} value={y}>{y}</option>)}
          </select></label>
        )}
        <button className="pixel-btn start-btn" disabled={busy || !(Number(amount) > 0)}
          onClick={() => deposit({ product_id: product.id, amount: Number(amount), term_years: product.kind === "fixed" ? term : undefined })}>{t("DEPOSIT")}</button>
      </div>
      {preview && (
        <p className="preview-line">{t("In")} {years} {t("yr")}: {t("about")} <b>{rupees(preview.expected_value)}</b> (+{rupees(preview.expected_interest)}), {t("worth")} {rupees(preview.buying_power_today)} {t("in today's money.")} <small>{product.kind === "market" ? t("Markets can fall too.") : ""}</small></p>
      )}

      <h2 className="section-head">{t("YOUR HOLDINGS")}</h2>
      {(gs.holdings || []).filter((h) => h.amount > 0).length === 0 ? <p className="place-hint">{t("Nothing deposited yet.")}</p> : (
        <ul className="holding-list">
          {gs.holdings.filter((h) => h.amount > 0).map((h) => {
            const p = E.PRODUCTS[h.product];
            const locked = p.kind === "fixed" && p.break_penalty_pct == null;
            return (
              <li key={h.id}>
                <span>{t(p.name)}{h.term_years ? ` · ${h.term_years} ${t("yr")} ${t("from")} Y${h.start_year}` : ""}<b>{rupees(h.amount)}</b></span>
                <button className="pixel-btn close-btn" disabled={busy || locked} onClick={() => withdraw({ holding_id: h.id })}>
                  {locked ? t("LOCKED") : p.kind === "fixed" ? `${t("BREAK")} (-${p.break_penalty_pct}% & ${t("interest")})` : t("WITHDRAW ALL")}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <h2 className="section-head">{t("INSURANCE")}</h2>
      <p className="place-hint">{rupees(premium)} {t("for this year. It can reduce the cost of a covered emergency.")}</p>
      <button className="pixel-btn submit-btn" disabled={busy || insured || gs.year < 1} onClick={buyInsurance}>{insured ? `✓ ${t("INSURED THIS YEAR")}` : t("BUY INSURANCE")}</button>
    </div>
  );
}

function WorkDesk({ income, onPayday }) {
  return (
    <div className="work-desk">
      <p className="place-hint">{t("Work income changes with your persona and the month. Check your latest pay estimate.")}</p>
      {income && <p className="payday-card">{t("Latest:")} <b>{rupees(income.income)}</b> · {income.type === "fixed" ? t("steadier pay") : t("variable pay")}</p>}
      <button className="pixel-btn submit-btn start-btn" onClick={onPayday}>{t("CHECK THIS MONTH'S PAY")}</button>
    </div>
  );
}

function Clinic({ gs, ui, onInsurance }) {
  const alreadyInsured = Boolean(ui.insurance) || (gs.flags || []).includes("health_insurance");
  return (
    <div>
      <p className="place-hint">{t("Insurance is a local budget choice. A covered medical surprise costs less when you are prepared.")}</p>
      <p className="payday-card">{t("Premium:")} <b>{rupees(E.insurancePremium(gs))}</b></p>
      <button className="pixel-btn submit-btn" disabled={alreadyInsured} onClick={onInsurance}>
        {alreadyInsured ? `✓ ${t("INSURANCE ACTIVE")}` : t("ADD INSURANCE TO MY BUDGET")}
      </button>
    </div>
  );
}

function Leisure({ place, onVisit }) {
  const isPark = place.id === "park";
  return (
    <div>
      <p className="place-hint">{isPark ? t("A walk outside is free and helps you reset.") : t("A short visit lifts your spirits without spending your whole budget.")}</p>
      <button className="pixel-btn submit-btn" onClick={onVisit}>{t("TAKE A BREAK")} · +{isPark ? 4 : 5} {t("HAPPINESS")}</button>
    </div>
  );
}

export default function MapPage() {
  const navigate = useNavigate();
  const gs = useGameStore((store) => store.gs);
  const ui = useGameStore((store) => store.ui);
  const mode = useGameStore((store) => store.mode);
  const language = useGameStore((store) => store.language);
  const offlineReason = useGameStore((store) => store.offlineReason);
  const busy = useGameStore((store) => store.busy);
  const fetchIncome = useGameStore((store) => store.fetchIncome);
  const takeBreak = useGameStore((store) => store.takeBreak);
  const openEvent = useGameStore((store) => store.openEvent);
  const openScam = useGameStore((store) => store.openScam);
  const endYear = useGameStore((store) => store.endYear);
  const dismissBubble = useGameStore((store) => store.dismissBubble);
  const [openPlace, setOpenPlace] = useState(null);
  const [truckX, setTruckX] = useState(SPOT_START);
  const [bouncing, setBouncing] = useState(null);
  const [miniGame, setMiniGame] = useState(null);
  const timer = useRef(null);
  const phase = gs?.phase;

  useEffect(() => {
    if (phase === "report" || phase === "finished") navigate("/month-end");
    else if (phase === "tutorial" || (phase === "year" && !ui.planned)) navigate("/plan");
  }, [phase, ui.planned, navigate]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (phase === "year" && gs && !E.yearHad(gs, E.EVENTS, "regular") && ui.eventNone !== gs.year && !ui.modal) openEvent("regular");
  }, [phase, gs?.year, gs?.year_events?.length, ui.eventNone, ui.modal, openEvent]);

  if (!gs) {
    return (
      <section className="placeholder-page"><div className="pixel-window placeholder-window">
        <div className="window-title"><span>{t("NO GAME YET")}</span></div><p>{t("Join a class to explore the town.")}</p>
        <Link className="pixel-btn" to="/">{t("GO TO JOIN")}</Link></div></section>
    );
  }

  const v = view(gs);
  const places = story.places || [];
  const eventWaiting = Boolean(gs.pending_event) || (!E.yearHad(gs, E.EVENTS, "regular") && ui.eventNone !== gs.year);
  const scamWaiting = !ui.scamDone[gs.year];
  const badges = { home: eventWaiting, upi: scamWaiting };
  const goalPct = Math.max(0, Math.min(100, Math.round(((v.net_worth || 0) / Math.max(1, ui.goal || 1)) * 100)));
  const modal = ui.modal;
  const bubble = !modal && !openPlace && !miniGame ? ui.bubbles?.[0] : null;

  function tapPlace(place, index) {
    setBouncing(place.id);
    setTruckX(SPOT_START + index * SPOT_GAP);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setBouncing(null);
      if (place.id === "home" && eventWaiting) { openEvent("regular"); return; }
      if (place.id === "upi" && scamWaiting) { openScam(); return; }
      setOpenPlace(place);
    }, 480);
  }

  return (
    <section className={`map-page lang-${language.toLowerCase()}`}>
      <div className="map-header">
        <div>
              <p className="eyebrow">{t("YEAR")} {gs.year} · {t(v.stage?.name || "")}</p>
              <p className="month-income">{t("WALLET")} <b>{rupees(gs.wallet)}</b> · {t("auto-save")} {rupees(gs.auto_save)}/{t("month")}</p>
        </div>
        <div className="header-actions">
          <button className="pixel-btn end-btn" onClick={endYear} disabled={busy || Boolean(modal)}>{busy ? "..." : `${t("END YEAR")} ▸`}</button>
        </div>
      </div>
      {mode === "offline" && offlineReason && <p className="offline-note">○ {t("Offline:")} {t(offlineReason)}</p>}

      <div className="goal-strip" aria-label={`${t("Goal progress")} ${goalPct}%`}>
        <span>{t("GOAL")} {rupees(ui.goal)}</span>
        <span className="goal-track"><span style={{ width: `${goalPct}%` }} /></span>
        <span>{goalPct}%</span>
      </div>

      <div className="town" tabIndex={0} aria-label={t("Town map. Scroll sideways to see more places.")}>
        <div className="town-track" style={{ width: SPOT_START * 2 + SPOT_GAP * (places.length - 1) + 160 }}>
          <span className="pixel-cloud town-cloud t1" />
          <span className="pixel-cloud town-cloud t2" />
          <Skyline />
          <div className="town-ground" />
          {[180, 640, 860].map((x, i) => <span key={x} className="town-flower" style={{ left: x }}><Sunflower size={i % 2 ? 3 : 2} /></span>)}
          {places.map((place, index) => {
            const Building = BUILDINGS[place.id];
            return (
              <button key={place.id} className={`place${bouncing === place.id ? " bounce" : ""}`}
                    style={{ left: SPOT_START + index * SPOT_GAP }} onClick={() => tapPlace(place, index)} aria-label={`${t(place.name)}: ${t(place.hint)}`}>
                {Building && <Building size={190} />}
                <span className="place-name">{t(place.name)}</span>
                {badges[place.id] && <span className="place-badge" aria-label={t("Something new")}>!</span>}
              </button>
            );
          })}
          <div className="food-truck" style={{ left: truckX + 26 }} aria-hidden="true"><FoodTruck size={6} /></div>
        </div>
      </div>
      <p className="place-hint town-hint">{t("Tap a place. END YEAR opens your next decision.")}</p>

      {bubble && <SpeechBubble bubble={bubble} onNext={dismissBubble} />}

      {openPlace && (
        <div className="modal-scrim" onClick={() => setOpenPlace(null)}>
          <div className="pixel-window modal-window place-window pop-in" role="dialog" aria-modal="true" aria-labelledby="place-title" onClick={(event) => event.stopPropagation()}>
            <div className="window-title"><span id="place-title">{t(openPlace.name).toUpperCase()}</span></div>
            <div className="modal-body">
              <p className="place-hint">{t(openPlace.hint)}</p>
              {openPlace.id === "kirana" && <Store gs={gs} />}
              {openPlace.id === "bank" && <Bank gs={gs} ui={ui} onWatchReel={(reelId) => navigate(`/reels?id=${encodeURIComponent(reelId)}`)} />}
              {openPlace.id === "home" && <p className="intro-text">{eventWaiting ? t("A new card is in the mailbox.") : t("No new mail this year.")}</p>}
              {openPlace.id === "work" && <WorkDesk income={ui.lastPayday} onPayday={async () => {
                try { await fetchIncome(); } catch (error) { useGameStore.getState().setError(error); }
              }} />}
              {openPlace.id === "hospital" && <Clinic gs={gs} ui={ui} onInsurance={async () => {
                try { await useGameStore.getState().buyInsurance(); } catch (error) { useGameStore.getState().setError(error); }
              }} />}
              {(openPlace.id === "friend" || openPlace.id === "park") && <Leisure place={openPlace} onVisit={() => takeBreak(openPlace.id === "park" ? 4 : 5)} />}
              {miniGameFor(openPlace.id) && (
                <button className="pixel-btn mini-btn" onClick={() => { setMiniGame(miniGameFor(openPlace.id)); setOpenPlace(null); }}>
                  🎮 {t("PRACTICE")}: {t(story.miniGames?.[miniGameFor(openPlace.id)]?.title || "PLAY")}
                </button>
              )}
              <button className="pixel-btn close-btn" onClick={() => setOpenPlace(null)}>{t("CLOSE")}</button>
            </div>
          </div>
        </div>
      )}

      {miniGame && !modal && <MiniGameModal gameId={miniGame} onClose={() => setMiniGame(null)} />}
      {(modal?.type === "event" || modal?.type === "emergency") && <EventModal key={`e-${modal.event?.id}-${gs.year}`} />}
      {modal?.type === "scam" && <ScamModal key={`s-${modal.scam?.id}-${gs.year}`} />}
    </section>
  );
}
