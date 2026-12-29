// Original SVG artwork and the petal fall, shared by the invitation (index.html) and make.html.
// Colours of the "gopuram" look: maroon temple doors, gold studs, mango leaves and marigolds.
export const LOOK = {
  bg: "#5c0f1c",
  panel: "#7a1426",
  gold: "#f2b51d",
  petals: ["#e0475b", "#f28aa0", "#c2183a", "#ff9f1c"],
};

/** One carved temple door (200 x 800). side "l" or "r" puts the ring handle at the inner edge. */
export function doorSVG(side, t = LOOK) {
  const inner = side === "l" ? 186 : 14;
  let art = `<rect x="10" y="10" width="180" height="780" rx="4" fill="none" stroke="${t.gold}" stroke-width="6"/>`;
  art += `<rect x="22" y="22" width="156" height="756" rx="2" fill="none" stroke="${t.gold}" stroke-opacity=".4" stroke-width="1.5"/>`;
  art += `<path d="M10 120 Q100 30 190 120" fill="none" stroke="${t.gold}" stroke-width="4"/>`;
  for (let r = 0; r < 12; r++) {
    for (let c = 0; c < 3; c++) {
      const x = 45 + c * 55, y = 180 + r * 52;
      art += `<circle cx="${x}" cy="${y}" r="7" fill="${t.gold}"/><circle cx="${x}" cy="${y}" r="2.6" fill="${t.panel}"/>`;
    }
  }
  for (let r = 0; r < 11; r++) {
    const y = 206 + r * 52;
    art += `<path d="M45 ${y} L72 ${y - 16} L100 ${y} L128 ${y - 16} L155 ${y}" fill="none" stroke="${t.gold}" stroke-opacity=".45" stroke-width="2"/>`;
  }
  art += `<circle cx="100" cy="80" r="18" fill="${t.gold}"/><path d="M88 66 Q100 40 112 66" fill="${t.gold}"/><circle cx="100" cy="80" r="7" fill="${t.panel}"/>`;
  art += `<circle cx="${inner}" cy="420" r="12" fill="none" stroke="${t.gold}" stroke-width="4"/><circle cx="${inner}" cy="420" r="4" fill="${t.gold}"/>`;
  return `<svg viewBox="0 0 200 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false"><rect width="200" height="800" fill="${t.panel}"/>${art}<rect x="${side === "l" ? 196 : 0}" width="4" height="800" fill="rgba(0,0,0,.35)"/></svg>`;
}

/** A toran: mango leaves and marigolds on a sagging string, as hung across a doorway. */
export function toranSVG(w = 1200, t = LOOK) {
  const sag = w > 700 ? 24 : 14;
  const y = (x) => 6 + sag * 4 * (x / w) * (1 - x / w);
  let a = "";
  for (let x = 12, i = 0; x < w; x += 24, i++) {
    const y0 = y(x);
    if (i % 2) {
      a += `<g transform="translate(${x} ${y0.toFixed(1)})"><path d="M0 0c-8 10-7 26 0 36c7-10 8-26 0-36z" fill="${i % 4 === 1 ? "#3f8a3a" : "#2f7232"}"/><path d="M0 3v29" stroke="#8cc06a" stroke-width="1"/></g>`;
    } else {
      a += `<g transform="translate(${x} ${(y0 + 6).toFixed(1)})"><path d="M0-6v6" stroke="${t.gold}" stroke-width="1.5"/><circle cy="6" r="7.5" fill="${i % 4 ? "#ff9f1c" : "#ffbf00"}"/><circle cy="6" r="3.4" fill="#e85d04"/></g>`;
    }
  }
  return `<svg viewBox="0 0 ${w} 64" preserveAspectRatio="xMidYMin slice" aria-hidden="true" focusable="false"><path d="M0 6Q${w / 2} ${6 + sag * 2} ${w} 6" fill="none" stroke="${t.gold}" stroke-width="2.5"/>${a}</svg>`;
}

/**
 * Petals drawn on a canvas. Default: a gentle fall for nine seconds after the doors open.
 * burst = true: one handful, used to celebrate a sent RSVP or a confirmed gift.
 * Returns a stop function.
 */
export function petals(canvas, colors = LOOK.petals, burst = false) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};
  let w = 0, h = 0, raf = 0, ps = [];
  const t0 = performance.now(), dur = burst ? 0 : 9000;
  const size = () => {
    const r = canvas.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    w = r.width; h = r.height;
    canvas.width = w * dpr; canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  size();
  const add = (y0) => ps.push({
    x: Math.random() * w, y: y0, s: 6 + Math.random() * 7, vy: 0.7 + Math.random() * 1.3, vx: -0.4 + Math.random() * 0.8,
    a: Math.random() * 6, va: -0.04 + Math.random() * 0.08, f: Math.random() * 6, vf: 0.03 + Math.random() * 0.05,
    c: colors[(Math.random() * colors.length) | 0],
  });
  if (burst) for (let i = 0; i < 46; i++) add(-20 - Math.random() * h * 0.45);
  const step = (now) => {
    if (!canvas.isConnected) return;
    if (now - t0 < dur && ps.length < 70 && Math.random() < 0.5) add(-20);
    ctx.clearRect(0, 0, w, h);
    ps = ps.filter((p) => p.y < h + 30);
    for (const p of ps) {
      p.y += p.vy; p.x += p.vx + Math.sin(p.y / 40) * 0.4; p.a += p.va; p.f += p.vf;
      ctx.save();
      ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.scale(Math.cos(p.f), 1);
      ctx.fillStyle = p.c; ctx.globalAlpha = 0.92;
      ctx.beginPath();
      ctx.moveTo(0, -p.s);
      ctx.quadraticCurveTo(p.s * 0.95, -p.s * 0.1, 0, p.s * 0.75);
      ctx.quadraticCurveTo(-p.s * 0.95, -p.s * 0.1, 0, -p.s);
      ctx.fill();
      ctx.restore();
    }
    if (ps.length || now - t0 < dur) raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return () => { cancelAnimationFrame(raf); ctx.clearRect(0, 0, w, h); };
}

/** Google Calendar "add event" link for an event with ISO start and end times. */
export function calendarUrl({ title, starts_at, ends_at, location }) {
  const g = (iso) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${g(starts_at)}/${g(ends_at)}&location=${encodeURIComponent(location)}`;
}
