// DOM wiring for make.html. The logic that matters (key storage, wording, validation) is in
// claude-key.js and wording.js, both tested.
import { STRINGS } from "./i18n.js";
import { doorSVG, toranSVG } from "./art.js";
import { createKeyStore } from "./claude-key.js";
import { validateDetails, templateWording, writeWithClaude, DEFAULT_MODEL } from "./wording.js";

const $ = (sel) => document.querySelector(sel);
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const config = globalThis.PELLIVERSE_CONFIG ?? {};
const MODEL = typeof config.model === "string" && config.model ? config.model : DEFAULT_MODEL;

// ---------- hero artwork ----------
// Telugu lives only in i18n.js, so the Telugu kicker and the door button are filled in here.
const kicker = $("#kicker");
kicker.textContent = STRINGS.te["hero.card_title"];
kicker.hidden = false;

const toran = $("#toran");
toran.innerHTML = toranSVG(1200);
// The page's one orchestrated moment: the toran swings down into place on load.
if (!reduceMotion && toran.animate) {
  toran.animate(
    [{ transform: "translateY(-70px) rotate(-1.5deg)" }, { transform: "translateY(0) rotate(1deg)", offset: 0.55 }, { transform: "rotate(-.4deg)", offset: 0.8 }, { transform: "none" }],
    { duration: 1500, easing: "cubic-bezier(.3,.7,.3,1)" },
  );
}
const screen = $("#phone-screen");
screen.innerHTML = `<span class="mini-glow"></span><span class="mini-doors"><span class="door l">${doorSVG("l")}</span><span class="door r">${doorSVG("r")}</span><span class="dt">${toranSVG(600)}</span><span class="openbtn"><span lang="te"></span><small></small></span></span>`;
screen.querySelector(".openbtn [lang]").textContent = STRINGS.te["open.button"];
screen.querySelector(".openbtn small").textContent = STRINGS.en["open.button"];

// ---------- copy helpers ----------
async function copyText(text, statusEl, done) {
  try {
    await navigator.clipboard.writeText(text);
    statusEl.className = "status";
    statusEl.textContent = done;
  } catch {
    statusEl.className = "status bad";
    statusEl.textContent = "Couldn't copy. Select the text and copy it yourself.";
  }
}
$("#copy-cmd").addEventListener("click", () => copyText($("#cmd").textContent, $("#copy-status"), "Commands copied."));

// ---------- your Claude API key ----------
const keys = createKeyStore();
const keyForm = $("#key-form");
const keyInput = $("#api-key");

function syncKeyState() {
  const saved = keys.load();
  const pill = $("#mode-pill");
  pill.textContent = saved ? "Using your key" : "Template mode";
  pill.classList.toggle("on", Boolean(saved));
  $("#remember").checked = Boolean(saved?.remembered);
  $("#forget-key").hidden = !saved;
  $("#mode-note").textContent = saved
    ? `Using your key with ${MODEL}. The request goes from this browser to Anthropic.`
    : "Template mode: add your Claude key for AI-written results.";
  keyInput.placeholder = saved ? "Saved. Paste a new key to replace it" : "sk-ant-…";
}

function keyError(msg) {
  $("#err-key").textContent = msg ?? "";
  if (msg) keyInput.setAttribute("aria-invalid", "true");
  else keyInput.removeAttribute("aria-invalid");
}

keyForm.addEventListener("submit", (ev) => {
  ev.preventDefault();
  const r = keys.save(keyInput.value, $("#remember").checked);
  if (!r.ok) {
    keyError(r.error);
    keyInput.focus();
    return;
  }
  keyError(null);
  keyInput.value = ""; // never left on screen or in the field
  $("#key-status").className = "status ok";
  $("#key-status").textContent = $("#remember").checked ? "Key saved on this device." : "Key saved until you close this tab.";
  syncKeyState();
});
keyInput.addEventListener("input", () => { if ($("#err-key").textContent) keyError(null); });
$("#remember").addEventListener("change", () => {
  // Moving a saved key between "this tab" and "this device" takes effect at once.
  const saved = keys.load();
  if (!saved) return;
  keys.save(saved.key, $("#remember").checked);
  $("#key-status").className = "status";
  $("#key-status").textContent = $("#remember").checked ? "Key now remembered on this device." : "Key now kept only until you close this tab.";
  syncKeyState();
});
$("#forget-key").addEventListener("click", () => {
  keys.clear();
  keyInput.value = "";
  keyError(null);
  $("#key-status").className = "status";
  $("#key-status").textContent = "Key removed from this browser. The studio uses the template.";
  syncKeyState();
  keyInput.focus();
});
syncKeyState();

// ---------- wording studio ----------
const form = $("#wording-form");
const FIELDS = ["bride", "groom", "date", "time", "venue", "notes"];
const read = () => Object.fromEntries(new FormData(form));
let submitted = false;

function showFieldError(name, msg) {
  const err = $(`#err-${name}`);
  const input = form.elements[name];
  err.textContent = msg ?? "";
  if (msg) input.setAttribute("aria-invalid", "true");
  else input.removeAttribute("aria-invalid");
}

function showSummary(errors) {
  const box = $("#summary");
  const list = $("#summary-list");
  const entries = Object.entries(errors);
  box.hidden = entries.length === 0;
  list.replaceChildren(
    ...entries.map(([name, msg]) => {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.href = `#w-${name}`;
      a.textContent = msg;
      a.addEventListener("click", (ev) => { ev.preventDefault(); form.elements[name].focus(); });
      li.append(a);
      return li;
    }),
  );
}

// Validate when a field is left, and while typing only to clear an error already shown.
for (const name of FIELDS) {
  const input = form.elements[name];
  input.addEventListener("blur", () => {
    if (!input.value && !submitted) return; // no errors for untouched fields
    showFieldError(name, validateDetails(read())[name]);
  });
  input.addEventListener("input", () => {
    if (!$(`#err-${name}`).textContent) return;
    if (!validateDetails(read())[name]) showFieldError(name, null);
  });
}

function render(wording) {
  $("#result-empty").hidden = true;
  $("#result-body").hidden = false;
  $("#result-source").textContent =
    wording.source === "claude" ? `Written by Claude (${wording.model}) with your key.` : "Template mode: add your Claude key for AI-written results.";
  $("#result-source").classList.toggle("ai", wording.source === "claude");
  $("#card-te").textContent = wording.te;
  $("#card-te-wrap").hidden = !wording.te;
  $("#card-en").textContent = wording.en;
  $("#card-en-wrap").hidden = !wording.en;
  $("#wa-text").textContent = wording.whatsapp || "Claude didn't write a WhatsApp message this time. Press Write my wording again.";
  $("#result-status").textContent = "";
}

form.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  submitted = true;
  const values = read();
  const errors = validateDetails(values);
  for (const name of FIELDS) showFieldError(name, errors[name]);
  showSummary(errors);
  const status = $("#wording-status");
  if (Object.keys(errors).length) {
    status.className = "status";
    status.textContent = "";
    $("#summary").focus();
    return;
  }
  const saved = keys.load();
  if (!saved) {
    render(templateWording(values));
    status.className = "status";
    status.textContent = "Wording filled in from the template.";
    return;
  }
  const btn = $("#wording-submit");
  btn.disabled = true;
  btn.textContent = "Writing with Claude…";
  status.className = "status";
  status.textContent = "Asking Claude. This usually takes a few seconds.";
  const r = await writeWithClaude({ details: values, apiKey: saved.key, model: MODEL });
  btn.disabled = false;
  btn.textContent = "Write my wording";
  if (r.ok) {
    render(r.wording);
    status.className = "status ok";
    status.textContent = "Your wording is ready.";
  } else {
    // Input stays as typed; offer the template as a way out.
    status.className = "status bad";
    status.replaceChildren(document.createTextNode(`${r.error} `));
    const fallback = document.createElement("button");
    fallback.type = "button";
    fallback.className = "linkish";
    fallback.textContent = "Use the template instead";
    fallback.addEventListener("click", () => {
      render(templateWording(values));
      status.className = "status";
      status.textContent = "Wording filled in from the template.";
    });
    status.append(fallback);
  }
});

for (const b of document.querySelectorAll("[data-copy]")) {
  b.addEventListener("click", () => copyText(document.getElementById(b.dataset.copy).textContent, $("#result-status"), `${b.textContent.replace("Copy ", "")} copied.`));
}

// ---------- mobile bar: shown once the hero has scrolled away, hidden at the studio ----------
const mbar = $("#mbar");
const seen = { hero: true, studio: false };
const syncBar = () => {
  const on = !seen.hero && !seen.studio;
  mbar.classList.toggle("on", on);
  mbar.setAttribute("aria-hidden", String(!on));
  mbar.querySelector("a").tabIndex = on ? 0 : -1;
};
if ("IntersectionObserver" in window) {
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) seen[e.target.classList.contains("hero") ? "hero" : "studio"] = e.isIntersecting;
    syncBar();
  });
  io.observe($(".hero"));
  io.observe($(".studio-band"));
}
