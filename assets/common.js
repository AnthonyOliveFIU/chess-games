// Shared helpers for the list and review pages.
const ICON = {
  star: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6L2.5 9.4l6.6-.8z"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
};

const CLASS = {
  best: { label: "Best", noun: "the best move", glyph: ICON.star },
  good: { label: "Good", noun: "a good move", glyph: ICON.check },
  inaccuracy: { label: "Inaccuracy", noun: "an inaccuracy", glyph: "?!" },
  mistake: { label: "Mistake", noun: "a mistake", glyph: "?" },
  blunder: { label: "Blunder", noun: "a blunder", glyph: "??" },
};
const CLASS_ORDER = ["best", "good", "inaccuracy", "mistake", "blunder"];

function badge(cls) {
  const c = CLASS[cls];
  return c ? `<span class="badge ${cls}" title="${c.label}" role="img" aria-label="${c.label}">${c.glyph}</span>` : "";
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
}

// "W" / "L" / "D" from my perspective.
function outcome(result, me) {
  if (result === "1/2-1/2") return { key: "draw", short: "D", label: "Draw" };
  const won = (result === "1-0") === (me === "white");
  return won ? { key: "win", short: "W", label: "Win" } : { key: "loss", short: "L", label: "Loss" };
}

// Lichess-style win% <-> centipawn conversion, used for the eval bar label.
function pawnsFromWin(winWhite) {
  const w = Math.min(Math.max(winWhite / 100, 0.001), 0.999);
  return Math.log(w / (1 - w)) / 0.00368208 / 100;
}

function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : ""; }

function fmtDate(d) {
  if (!d) return "";
  const [y, m, day] = d.split(".").map(Number);
  return new Date(y, m - 1, day).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}
