// DOM wiring. Logic that matters (validation, routing, gift flow) lives in tested modules.
import { STRINGS, t } from "./i18n.js";
import { tokenFromPath } from "./router.js";
import { formatEventDate, formatEventTimeRange } from "./format.js";
import { validateRsvpForm, toPayload } from "./rsvp-form.js";
import { startGift } from "./gift.js";
import { api } from "./api.js";
import { openCheckout } from "./checkout.js";
import { PUBLIC_EVENTS } from "./site-data.js";
import { LOOK, doorSVG, toranSVG, petals, calendarUrl } from "./art.js";

const $ = (sel) => document.querySelector(sel);
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const state = {
  lang: localStorage.getItem("pelliverse.lang") === "en" ? "en" : "te",
  token: tokenFromPath(location.pathname),
  invite: null,
  events: PUBLIC_EVENTS,
  statuses: {}, // element id -> { key, vars, kind }
};

// ---------- language ----------
function applyLang() {
  const { lang } = state;
  document.documentElement.lang = lang;
  document.title = t(lang, "meta.title");
  for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = t(lang, el.dataset.i18n);
  for (const el of document.querySelectorAll("[data-i18n-aria]")) el.setAttribute("aria-label", t(lang, el.dataset.i18nAria));
  for (const btn of document.querySelectorAll(".lang-btn")) {
    btn.textContent = STRINGS[btn.dataset.lang]["lang.name"];
    btn.lang = btn.dataset.lang;
    btn.setAttribute("aria-pressed", String(btn.dataset.lang === lang));
  }
  if (state.invite) {
    $("#greeting").textContent = t(lang, "hero.greeting", { name: state.invite.guest.display_name });
    $("#headcount-hint").textContent = t(lang, "rsvp.max", { n: state.invite.guest.allowed_count });
    $("#schedule-intro").textContent = t(lang, "schedule.intro_guest");
  }
  for (const [id, s] of Object.entries(state.statuses)) setStatus(id, s.key, s.vars, s.kind);
  renderTimeline();
  renderCountdown();
}

for (const btn of document.querySelectorAll(".lang-btn")) {
  btn.addEventListener("click", () => {
    state.lang = btn.dataset.lang;
    localStorage.setItem("pelliverse.lang", state.lang);
    applyLang();
  });
}

function setStatus(id, key, vars = {}, kind = "") {
  const el = document.getElementById(id);
  if (!key) { delete state.statuses[id]; el.textContent = ""; el.className = "status"; return; }
  state.statuses[id] = { key, vars, kind };
  el.hidden = false;
  el.textContent = t(state.lang, key, vars);
  el.className = `status ${kind}`;
}

// ---------- thoranam (mango leaves and marigolds on a string) ----------
function drawThoranam() {
  const g = $(".thoranam .leaves");
  const ns = "http://www.w3.org/2000/svg";
  const n = 23;
  for (let i = 0; i < n; i++) {
    const x = 13 + i * ((600 - 26) / (n - 1));
    const u = x / 600; // quadratic bezier y on the string
    const y = (1 - u) ** 2 * 8 + 2 * (1 - u) * u * 40 + u ** 2 * 8;
    if (i % 2 === 0) {
      const len = 34 + (i % 4 === 0 ? 10 : 0);
      const el = document.createElementNS(ns, "path");
      el.setAttribute("d", `M${x} ${y} c-9 ${len * 0.35} -8 ${len * 0.75} 0 ${len} c8 ${-len * 0.25} 9 ${-len * 0.65} 0 ${-len}z`);
      el.setAttribute("class", i % 4 === 0 ? "leaf" : "leaf dark");
      el.style.setProperty("--i", String(i));
      g.append(el);
    } else {
      // a marigold: orange bloom with a deeper heart, hanging from a short gold thread
      const bloom = document.createElementNS(ns, "g");
      bloom.setAttribute("class", "leaf bud");
      bloom.style.setProperty("--i", String(i));
      bloom.innerHTML = `<path d="M${x} ${y}v6" class="thread"/><circle cx="${x}" cy="${y + 12}" r="7" class="petal${i % 4 === 1 ? " gold" : ""}"/><circle cx="${x}" cy="${y + 12}" r="3.2" class="heart"/>`;
      g.append(bloom);
    }
  }
}

// ---------- opening: temple doors swing open in gold light, then petals fall ----------
// The one orchestrated moment. Drawn only by script, so without JS the invitation is simply shown.
let stopPetals = () => {};
const canvas = $("#petals");
const burst = () => { if (!reduceMotion) { stopPetals(); stopPetals = petals(canvas, LOOK.petals, true); } };

const session = {
  get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* storage off: doors show again next time */ } },
};

function buildDoors() {
  if (session.get("pelliverse.opened") === "1") return null;
  const glow = document.createElement("div");
  glow.className = "glow";
  glow.setAttribute("aria-hidden", "true");
  const doors = document.createElement("div");
  doors.className = "doors";
  doors.innerHTML = `<div class="door l">${doorSVG("l")}</div><div class="door r">${doorSVG("r")}</div><div class="dt" aria-hidden="true">${toranSVG(600)}</div>`;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "openbtn";
  const te = document.createElement("span");
  te.lang = "te";
  te.textContent = STRINGS.te["open.button"];
  const en = document.createElement("small");
  en.lang = "en";
  en.textContent = STRINGS.en["open.button"];
  btn.append(te, en);
  doors.append(btn);
  document.body.append(glow, doors);
  document.body.classList.add("pre");
  for (const el of [$("#main"), $(".foot")]) el.inert = true;
  [...document.querySelectorAll(".rv")].forEach((el, i) => el.style.setProperty("--i", String(Math.min(i, 8))));

  let focusMain = false;
  const reveal = () => {
    for (const el of [$("#main"), $(".foot")]) el.inert = false;
    if (focusMain) $("#main").focus({ preventScroll: true });
    document.body.classList.add("reveal");
    document.body.classList.remove("pre", "locked");
    if (!reduceMotion) stopPetals = petals(canvas, LOOK.petals);
  };
  const finish = () => { doors.remove(); glow.remove(); };
  let opened = false;
  const open = ({ instant = false } = {}) => {
    if (opened) return;
    opened = true;
    session.set("pelliverse.opened", "1");
    btn.hidden = true;
    if (instant || reduceMotion || !doors.animate) { reveal(); finish(); return; }
    const [l, r] = doors.querySelectorAll(".door");
    const opt = { duration: 1900, easing: "cubic-bezier(.65,.02,.3,1)", fill: "forwards" };
    l.animate([{ transform: "rotateY(0)" }, { transform: "rotateY(-104deg)" }], opt);
    r.animate([{ transform: "rotateY(0)" }, { transform: "rotateY(104deg)" }], opt);
    doors.animate([{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: 2300, fill: "forwards" }).finished.then(finish, finish);
    glow.animate([{ opacity: 0, transform: "scale(.6)" }, { opacity: 0.9, transform: "scale(1)", offset: 0.35 }, { opacity: 0, transform: "scale(1.25)" }], { duration: 2600, easing: "ease-out", fill: "forwards" });
    doors.classList.add("gone");
    setTimeout(reveal, 900);
  };
  // keyboard focus moves into the invitation once it is revealed (the button itself goes away)
  btn.addEventListener("click", () => { focusMain = true; open(); });
  document.body.classList.add("locked");
  return open;
}

// ---------- schedule ----------
function renderTimeline() {
  const { lang } = state;
  const ol = $("#timeline");
  ol.replaceChildren(
    ...state.events.map((e) => {
      const li = document.createElement("li");
      if (e.kind === "pelli") li.className = "main";
      const date = document.createElement("span");
      date.className = "ev-date";
      date.textContent = formatEventDate(e.starts_at, lang);
      const time = document.createElement("span");
      time.className = "ev-time";
      time.textContent = formatEventTimeRange(e.starts_at, e.ends_at, lang);
      const h = document.createElement("h3");
      h.textContent = t(lang, `event.${e.kind}`);
      const p = document.createElement("p");
      p.textContent = t(lang, `event.${e.kind}_desc`);
      li.append(date, time, h, p);
      if (e.venue_name) {
        const place = document.createElement("p");
        place.className = "ev-place";
        place.textContent = `${e.venue_name}, ${e.venue_address}`;
        li.append(place);
      }
      return li;
    }),
  );
}

// ---------- countdown and calendar link (to the wedding ceremony, or the guest's first event) ----------
const target = () => state.events.find((e) => e.kind === "pelli") ?? state.events[0];

function renderCountdown() {
  const ev = target();
  if (!ev) return;
  $("#cd-event").textContent = t(state.lang, `event.${ev.kind}`);
  const cal = $("#cal-link");
  cal.href = calendarUrl({
    title: t(state.lang, "meta.title"),
    starts_at: ev.starts_at,
    ends_at: ev.ends_at,
    location: ev.venue_name ? `${ev.venue_name}, ${ev.venue_address}` : `${t(state.lang, "venue.name")}, ${t(state.lang, "venue.address")}`,
  });
  cal.hidden = false;
  tick();
}

function tick() {
  const ev = target();
  const left = ev ? Math.floor((new Date(ev.starts_at).getTime() - Date.now()) / 1000) : 0;
  $("#countdown").hidden = left <= 0;
  if (left <= 0) return;
  const v = [Math.floor(left / 86400), Math.floor(left / 3600) % 24, Math.floor(left / 60) % 60, left % 60];
  ["d", "h", "m", "s"].forEach((k, i) => { $(`#cd-${k}`).textContent = String(v[i]); });
}
setInterval(tick, 1000);

// ---------- RSVP ----------
const form = $("#rsvp-form");
const readForm = () => {
  const fd = new FormData(form);
  return {
    attending: fd.get("attending") ?? "",
    headcount: fd.get("headcount") ?? "",
    meal: fd.get("meal") ?? "",
    message: fd.get("message") ?? "",
  };
};

function syncAttending() {
  const v = readForm().attending;
  $("#when-yes").hidden = v === "no";
}
form.addEventListener("change", syncAttending);

// − / + buttons beside the head count, kept between 1 and the guest's allowed count.
form.addEventListener("click", (ev) => {
  const step = ev.target.closest("[data-step]");
  if (!step) return;
  const input = $("#headcount");
  const max = Number(input.max) || 1;
  const now = Number(input.value) || 0;
  input.value = String(Math.max(1, Math.min(max, now + Number(step.dataset.step))));
});

function showErrors(errors) {
  const allowed = state.invite.guest.allowed_count;
  for (const f of ["attending", "headcount", "meal", "message"]) {
    const el = document.getElementById(`err-${f}`);
    el.textContent = errors[f] ? t(state.lang, errors[f], { n: allowed }) : "";
    const input = f === "headcount" ? $("#headcount") : f === "message" ? $("#message") : null;
    input?.setAttribute("aria-invalid", String(Boolean(errors[f])));
  }
}

const SERVER_FIELD_ERRORS = { attending: "err.attending", headcount: "err.headcount", meal: "err.meal", message: "err.message" };

form.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const values = readForm();
  const errors = validateRsvpForm(values, state.invite.guest.allowed_count);
  showErrors(errors);
  if (Object.keys(errors).length) {
    form.querySelector('[aria-invalid="true"], fieldset .err:not(:empty)')?.closest(".field")?.querySelector("input, textarea")?.focus();
    return;
  }
  const btn = $("#rsvp-submit");
  btn.disabled = true;
  setStatus("rsvp-status", "rsvp.sending");
  const res = await api.post("/api/rsvp", toPayload(state.token, values));
  btn.disabled = false;
  if (res.ok) {
    const r = res.data.rsvp;
    setStatus("rsvp-status", r.attending ? "rsvp.saved_yes" : "rsvp.saved_no", { n: r.headcount }, "ok");
    $("#rsvp-update").hidden = false;
    if (r.attending) burst();
  } else if (res.status === 400 && res.data?.fields) {
    const mapped = Object.fromEntries(
      Object.entries(res.data.fields).map(([k, v]) => [k, k === "headcount" && v === "exceeds_allowed" ? "err.headcount_max" : SERVER_FIELD_ERRORS[k]]),
    );
    showErrors(mapped);
    setStatus("rsvp-status", "err.server", {}, "bad");
  } else {
    setStatus("rsvp-status", res.status === 0 ? "err.network" : "err.server", {}, "bad");
  }
});

function prefill(rsvp, allowed) {
  $("#headcount").max = String(allowed);
  $("#headcount").value = String(rsvp?.attending ? rsvp.headcount : Math.min(allowed, 1));
  if (!rsvp) return;
  form.querySelector(`input[name="attending"][value="${rsvp.attending ? "yes" : "no"}"]`).checked = true;
  if (rsvp.meal) form.querySelector(`input[name="meal"][value="${rsvp.meal}"]`).checked = true;
  $("#message").value = rsvp.message ?? "";
  $("#rsvp-update").hidden = false;
  syncAttending();
}

// ---------- gift ----------
const presets = [...document.querySelectorAll(".preset")];
const syncPresets = () => { for (const b of presets) b.setAttribute("aria-pressed", String(b.dataset.amount === $("#gift-amount").value)); };
for (const b of presets) b.addEventListener("click", () => { $("#gift-amount").value = b.dataset.amount; syncPresets(); });
$("#gift-amount").addEventListener("input", syncPresets);
$("#gift-form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const amount = Number($("#gift-amount").value);
  const btn = $("#gift-submit");
  btn.disabled = true;
  setStatus("gift-status", "gift.processing");
  let result;
  try {
    result = await startGift({ api, openCheckout, token: state.token, amount, name: state.invite.guest.display_name });
  } catch {
    result = { state: "failed", error: "gift.err_order" };
  }
  btn.disabled = false;
  if (result.state === "paid") { setStatus("gift-status", "gift.paid", {}, "ok"); burst(); }
  else if (result.state === "cancelled") setStatus("gift-status", "gift.cancelled");
  else setStatus("gift-status", result.error, {}, "bad");
});

// ---------- boot ----------
async function loadInvite() {
  if (!state.token) return;
  setStatus("invite-status", "invite.loading");
  const res = await api.get(`/api/invite/${encodeURIComponent(state.token)}`);
  if (!res.ok) {
    setStatus("invite-status", res.status === 404 ? "invite.not_found" : "err.network", {}, "bad");
    return;
  }
  setStatus("invite-status", null);
  $("#invite-status").hidden = true;
  state.invite = res.data;
  state.events = res.data.events;
  $("#personal").hidden = false;
  $("#rsvp-public").hidden = true;
  $("#gift-public").hidden = true;
  form.hidden = false;
  $("#gift-form").hidden = false;
  prefill(res.data.rsvp, res.data.guest.allowed_count);
  applyLang();
}

drawThoranam();
const openDoors = buildDoors();
// The skip link also opens the doors at once, so keyboard and screen reader users go straight in.
document.querySelector("[data-skip]").addEventListener("click", () => openDoors?.({ instant: true }));
applyLang();
loadInvite();
