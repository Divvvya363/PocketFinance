import { useEffect, useState, useLayoutEffect, useRef } from "react";
import { Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { t, useGameStore } from "./store.js";
import Meters from "./components/meters.jsx";
import Join from "./pages/join.jsx";
import MapPage from "./pages/map.jsx";
import Planner from "./pages/planner.jsx";
import MonthEnd from "./pages/monthEnd.jsx";
import Finale from "./pages/finale.jsx";
import Reels from "./pages/reels.jsx";
import Dashboard from "./pages/dashboard.jsx";

const DISCLAIMER = "Educational only. Simulations are assumptions, not promises. We never recommend real products.";

const pages = [
  { path: "/plan", label: "PLAN" },
  { path: "/map", label: "TOWN" },
  { path: "/month-end", label: "REPORT" },
  { path: "/finale", label: "FINALE" },
  { path: "/reels", label: "REELS" },
  { path: "/dashboard", label: "STATS" },
];

function Layout({ children }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const language = useGameStore((store) => store.language);
  const state = useGameStore((store) => store.state);
  const toasts = useGameStore((store) => store.toasts);
  const dismissToast = useGameStore((store) => store.dismissToast);
  const offlineForced = useGameStore((store) => store.offlineForced);
  const setOfflineForced = useGameStore((store) => store.setOfflineForced);
  const setNetworkOnline = useGameStore((store) => store.setNetworkOnline);
  const gs = useGameStore((store) => store.gs);
  const showHud = Boolean(gs) && location.pathname !== "/";
  const hudRef = useRef(null);
  const topbarRef = useRef(null);

  // Pop-ups open below the stats box (phones) or beside it (wide screens): publish where it ends.
  useLayoutEffect(() => {
    const root = document.documentElement;
    const node = hudRef.current;
    const bar = topbarRef.current;
    const bottomOf = (el) => (el ? Math.max(0, Math.round(el.getBoundingClientRect().bottom)) : 0);
    if (!showHud || !node) { root.style.setProperty("--hud-bottom", "0px"); root.style.setProperty("--topbar-bottom", `${bottomOf(bar)}px`); return undefined; }
    const update = () => {
      root.style.setProperty("--hud-bottom", `${bottomOf(node)}px`);
      root.style.setProperty("--topbar-bottom", `${bottomOf(bar)}px`);
    };
    update();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    observer?.observe(node);
    if (bar) observer?.observe(bar);
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      observer?.disconnect();
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [showHud, location.pathname]);
  const loadLanguage = useGameStore((store) => store.loadLanguage);
  const happiness = gs?.happiness ?? state?.happiness ?? 70;
  const filledHearts = Math.max(0, Math.min(5, Math.round(happiness / 20)));

  useEffect(() => {
    const online = () => setNetworkOnline(true);
    const offline = () => setNetworkOnline(false);
    setNetworkOnline(typeof navigator === "undefined" ? true : navigator.onLine);
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    return () => {
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
    };
  }, [setNetworkOnline]);

  async function changeLanguage(nextLanguage) {
    try {
      await loadLanguage(nextLanguage);
    } catch (error) {
      useGameStore.getState().setError(error);
    }
  }

  return (
    <div className={`game-shell${showHud ? " with-hud" : ""} lang-${language.toLowerCase()}${location.pathname === "/map" ? " map-theme" : ""}${location.pathname === "/" ? " join-theme" : ""}`}>
      <div className="sky-decor" aria-hidden="true">
        <span className="pixel-cloud cloud-one" />
        <span className="pixel-cloud cloud-two" />
      </div>
      <header className="topbar" ref={topbarRef}>
        <button className="pixel-btn lime-btn" onClick={() => setMenuOpen(!menuOpen)}>
          {t("MENU")}
        </button>
        <Link className="brand-mark" to="/" aria-label={t("Pocket Quest home")}>POCKET QUEST</Link>
        <div className="heart-meter" aria-label={`${t("Happiness")} ${happiness} ${t("out of 100")}`}>
          {Array.from({ length: 5 }, (_, index) => (
            <span className={index < filledHearts ? "heart" : "heart empty-heart"} key={index}>♥</span>
          ))}
          <small>{Math.round(happiness)}%</small>
        </div>
      </header>

      {menuOpen && (
        <div className="drawer-scrim" onClick={() => setMenuOpen(false)}>
          <nav className="pixel-window drawer" aria-label={t("Main menu")} onClick={(event) => event.stopPropagation()}>
            <div className="window-title"><span>{t("GAME MENU")}</span></div>
            <div className="drawer-links">
              <Link to="/" onClick={() => setMenuOpen(false)}>{t("JOIN")}</Link>
              {pages.map((page) => (
                <Link key={page.path} to={page.path} onClick={() => setMenuOpen(false)}>{t(page.label)}</Link>
              ))}
            </div>
            <div className="language-switch" aria-label={t("Choose language")}>
              {["EN", "HI", "TE"].map((option) => (
                <button
                  className={`pixel-btn language-btn${language === option ? " active" : ""}`}
                  key={option}
                  onClick={() => changeLanguage(option)}
                  aria-pressed={language === option}
                >
                  {option}
                </button>
              ))}
            </div>
            <button className={`pixel-btn offline-toggle${offlineForced ? " active" : ""}`} aria-pressed={offlineForced}
              onClick={() => setOfflineForced(!offlineForced)}>
              {offlineForced ? `✓ ${t("OFFLINE MODE")}` : t("OFFLINE MODE")}
            </button>
          </nav>
        </div>
      )}

      {showHud && <div className="hud-wrap" ref={hudRef}><Meters /></div>}

      <div className="toast-stack" aria-live="assertive">
        {toasts.map((item) => (
          <button key={item.id} className={`pixel-toast ${item.kind}`} onClick={() => dismissToast(item.id)} role="alert">
            <span className="toast-icon">{item.kind === "error" ? "!" : "★"}</span>{item.text}
          </button>
        ))}
      </div>

      <main className={`page-content${location.pathname === "/map" ? " wide" : ["/plan", "/month-end", "/finale"].includes(location.pathname) ? " medium" : ""}`}>
        {children}
      </main>
      {showHud && <nav className="bottom-nav" aria-label={t("Game navigation")}>
        {[["/map", "MAP"], ["/reels", "REELS"], ["/dashboard", "STATS"]].map(([path, label]) => (
          <Link key={path} className={location.pathname === path ? "active" : ""} to={path}>{t(label)}</Link>
        ))}
      </nav>}
      <footer className="pixel-ground"><span aria-hidden="true" /><p className="disclaimer">{t(DISCLAIMER)}</p></footer>
    </div>
  );
}

function PlaceholderPage({ title, description }) {
  return (
    <section className="placeholder-page">
      <p className="eyebrow">{t("YOUR NEXT PIXEL ADVENTURE")}</p>
      <h1>{title}</h1>
      <div className="pixel-window placeholder-window">
        <div className="window-title"><span>{title}</span></div>
        <p>{description}</p>
        <Link className="pixel-btn" to="/map">{t("BACK TO TOWN")}</Link>
      </div>
    </section>
  );
}

export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Join />} />
        <Route path="/map" element={<MapPage />} />
        <Route path="/plan" element={<Planner />} />
        <Route path="/month-end" element={<MonthEnd />} />
        <Route path="/finale" element={<Finale />} />
        <Route path="/reels" element={<Reels />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}