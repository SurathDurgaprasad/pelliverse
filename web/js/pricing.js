// DOM wiring for /pricing. The logic that matters (validation, order flow) is in order.js (tested).
import { PACKAGES, formatRupees } from "./packages.js";
import { startOrder } from "./order.js";
import { api } from "./api.js";
import { openCheckout } from "./checkout.js";
import { STRINGS } from "./i18n.js";
import { doorSVG, toranSVG } from "./art.js";

const $ = (sel) => document.querySelector(sel);
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const list = $("#prices");
const form = $("#order-form");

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

const from = formatRupees(Math.min(...PACKAGES.map((p) => p.rupees)));
for (const el of document.querySelectorAll("[data-from]")) el.textContent = from;

// ---------- packages ----------
const pick = $("#order-pick");
const included = $("#order-included");
const cards = new Map();

function choose(id) {
  const p = PACKAGES.find((x) => x.id === id);
  if (!p) return;
  form.elements.package.value = p.id;
  $("#order-h").textContent = `Order ${p.name} (${formatRupees(p.rupees)})`;
  included.replaceChildren(...p.items.map((item) => Object.assign(document.createElement("li"), { textContent: item })));
  $("#order-submit").textContent = `Pay ${formatRupees(p.rupees)} securely`;
  for (const [pid, card] of cards) card.classList.toggle("picked", pid === p.id);
}

for (const p of PACKAGES) {
  const li = document.createElement("li");
  li.className = p.best ? "price best" : "price";
  if (p.best) {
    const tag = document.createElement("span");
    tag.className = "tag";
    tag.textContent = "Recommended";
    li.append(tag);
  }
  const h = document.createElement("h3");
  h.textContent = p.name;
  const amount = document.createElement("p");
  amount.className = "amount";
  amount.textContent = formatRupees(p.rupees);
  const once = document.createElement("p");
  once.className = "once";
  once.textContent = "paid once";
  const ul = document.createElement("ul");
  for (const item of p.items) {
    const i = document.createElement("li");
    i.textContent = item;
    ul.append(i);
  }
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = p.best ? "btn maroon" : "btn line";
  btn.textContent = `Choose ${p.name}`;
  btn.addEventListener("click", () => {
    form.hidden = false;
    choose(p.id);
    form.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    $("#order-name").focus({ preventScroll: true });
  });
  li.append(h, amount, once, ul, btn);
  list.append(li);
  cards.set(p.id, li);

  // the same choice inside the form, so the package can be changed without scrolling back up
  const label = document.createElement("label");
  const radio = Object.assign(document.createElement("input"), { type: "radio", name: "package", value: p.id });
  const b = document.createElement("b");
  b.textContent = p.name;
  const price = document.createElement("span");
  price.textContent = formatRupees(p.rupees);
  label.append(radio, b, price);
  pick.append(label);
}
pick.addEventListener("change", (ev) => { if (ev.target.name === "package") choose(ev.target.value); });

// ---------- order ----------
function showErrors(fields = {}) {
  for (const el of form.querySelectorAll(".err")) el.textContent = "";
  for (const el of form.querySelectorAll("[aria-invalid]")) el.removeAttribute("aria-invalid");
  for (const [k, msg] of Object.entries(fields)) {
    const err = document.getElementById(`err-${k}`);
    if (err) err.textContent = typeof msg === "string" && msg.includes(" ") ? msg : "Please check this field.";
    form.elements[k]?.setAttribute?.("aria-invalid", "true");
  }
  // take the person to the first thing to fix
  const first = Object.keys(fields)[0];
  if (first) (form.elements[first]?.focus ? form.elements[first] : form.querySelector(`[name="${first}"]`))?.focus();
}

form.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  const status = $("#order-status");
  const btn = $("#order-submit");
  showErrors();
  btn.disabled = true;
  status.className = "status";
  status.textContent = "Starting secure payment…";
  let result;
  try {
    result = await startOrder({ api, openCheckout, form: data });
  } catch {
    result = { state: "failed", message: "We could not start the payment. Please try again." };
  }
  btn.disabled = false;
  if (result.state === "paid") {
    status.className = "status ok";
    status.textContent = "Payment received. We will message you on WhatsApp within a day to collect your details.";
    form.reset();
    for (const card of cards.values()) card.classList.remove("picked");
  } else if (result.state === "invalid") {
    status.textContent = "";
    showErrors(result.fields);
  } else if (result.state === "unavailable") {
    status.className = "status bad";
    status.textContent = "Online payment is not switched on yet. Nothing was charged.";
  } else if (result.state === "cancelled") {
    status.textContent = "Payment window closed. Nothing was charged.";
  } else {
    status.className = "status bad";
    status.textContent = result.message;
  }
});

// ---------- mobile bar: shown once the hero has scrolled away, hidden at the packages ----------
const mbar = $("#mbar");
const seen = { hero: true, packages: false };
const syncBar = () => {
  const on = !seen.hero && !seen.packages;
  mbar.classList.toggle("on", on);
  mbar.setAttribute("aria-hidden", String(!on));
  mbar.querySelector("a").tabIndex = on ? 0 : -1;
};
if ("IntersectionObserver" in window) {
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) seen[e.target.id === "packages" ? "packages" : "hero"] = e.isIntersecting;
    syncBar();
  });
  io.observe($(".hero"));
  io.observe($("#packages"));
}
