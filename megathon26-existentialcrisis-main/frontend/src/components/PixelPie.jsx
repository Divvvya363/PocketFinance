import { rupees } from "./meters.jsx";
import { t } from "../store.js";

export const PIE_COLORS = {
  bills: "#2540b8", needs: "#5a78e8", wants: "#ff6fa5", surplus: "#b6f03c", surprises: "#f28c28",
  scams: "#e8344e", saved: "#4dc66a", invested: "#2bb5a0", essentials: "#8fa6ff", events: "#e8344e",
  premiums: "#2bb5a0", loan_payments: "#8f5bd6",
};

// A pie drawn on a coarse grid so it looks pixelated. slices: [{ key, label, value }]
export default function PixelPie({ slices = [], highlight = null, size = 168, grid = 22 }) {
  const valid = slices.filter((slice) => Number(slice.value) > 0);
  const total = valid.reduce((sum, slice) => sum + Number(slice.value), 0);
  if (!total) return <p className="pie-empty">{t("Nothing to chart yet.")}</p>;

  let start = 0;
  const ranges = valid.map((slice) => {
    const end = start + (Number(slice.value) / total) * Math.PI * 2;
    const range = { ...slice, start, end };
    start = end;
    return range;
  });

  const cells = [];
  const center = (grid - 1) / 2;
  for (let y = 0; y < grid; y += 1) {
    for (let x = 0; x < grid; x += 1) {
      const dx = x - center;
      const dy = y - center;
      if (Math.hypot(dx, dy) > grid / 2 - 0.4) continue;
      let angle = Math.atan2(dx, -dy); // 0 at 12 o'clock, clockwise
      if (angle < 0) angle += Math.PI * 2;
      const slice = ranges.find((range) => angle >= range.start && angle < range.end) || ranges[ranges.length - 1];
      cells.push(
        <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1"
          fill={PIE_COLORS[slice.key] || "#9aa0b5"}
          className={highlight && slice.key === highlight ? "pie-leak" : undefined} />,
      );
    }
  }

  return (
    <div className="pixel-pie">
      <svg viewBox={`-1 -1 ${grid + 2} ${grid + 2}`} width={size} height={size} shapeRendering="crispEdges" role="img"
        aria-label={valid.map((slice) => `${t(slice.label)} ${rupees(slice.value)}`).join(", ")}>
        <circle cx={center + 0.5} cy={center + 0.5} r={grid / 2 + 0.3} fill="#1a1a4a" />
        {cells}
      </svg>
      <ul className="pie-legend">
        {valid.map((slice) => (
          <li key={slice.key} className={highlight === slice.key ? "is-leak" : undefined}>
            <span className="swatch" style={{ background: PIE_COLORS[slice.key] || "#9aa0b5" }} />
            {t(slice.label)} <b>{rupees(slice.value)}</b> <small>{Math.round((slice.value / total) * 100)}%</small>
            {highlight === slice.key && <em> ◀ {t("LEAK")}</em>}
          </li>
        ))}
      </ul>
    </div>
  );
}
