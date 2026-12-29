// DOM wiring. Logic that matters (validation, routing, gift flow) lives in tested modules.
import { STRINGS, t } from "./i18n.js";
import { tokenFromPath } from "./router.js";
import { formatEventDate, formatEventTimeRange } from "./format.js";
import { validateRsvpForm, toPayload } from "./rsvp-form.js";
import { startGift } from "./gift.js";
import { api } from "./api.js";
import { openCheckout } from "./checkout.js";
import { PUBLIC_EVENTS } from "./site-data.js";

const $ = (sel) => document.querySelector(sel);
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

// ---------- thoranam (mango leaves on a string) ----------
function drawThoranam() {
  const g = $(".thoranam .leaves");
  const ns = "http://www.w3.org/2000/svg";
  const n = 23;
  for (let i = 0; i < n; i++) {
    const x = 13 + i * ((600 - 26) / (n - 1));
    const u = x / 600; // quadratic bezier y on the string
    const y = (1 - u) ** 2 * 8 + 2 * (1 - u) * u * 40 + u ** 2 * 8;
    const el = document.createElementNS(ns, "path");
    if (i % 2 === 0) {
      const len = 34 + (i % 4 === 0 ? 10 : 0);
      el.setAttribute("d", `M${x} ${y} c-9 ${len * 0.35} -8 ${len * 0.75} 0 ${len} c8 ${-len * 0.25} 9 ${-len * 0.65} 0 ${-len}z`);
      el.setAttribute("class", "leaf");
    } else {
      el.setAttribute("d", `M${x - 4} ${y + 6} a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0`);
      el.setAttribute("class", "bud leaf");
    }
    el.style.setProperty("--i", String(i));
    g.append(el);
  }
}

// ---------- schedule ----------
function renderTimeline() {
  const { lang } = state;
  const ol = $("#timeline");
  ol.replaceChildren(
    ...state.events.map((e) => {
      const li = document.createElement("li");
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
  if (result.state === "paid") setStatus("gift-status", "gift.paid", {}, "ok");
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
applyLang();
loadInvite();
