// DOM wiring for /pricing. The logic that matters (validation, order flow) is in order.js (tested).
import { PACKAGES, formatRupees } from "./packages.js";
import { startOrder } from "./order.js";
import { api } from "./api.js";
import { openCheckout } from "./checkout.js";

const $ = (sel) => document.querySelector(sel);
const list = $("#prices");
const form = $("#order-form");

for (const p of PACKAGES) {
  const li = document.createElement("li");
  li.className = p.best ? "price best" : "price";
  const h = document.createElement("h3");
  h.textContent = p.name;
  const amount = document.createElement("p");
  amount.className = "amount";
  amount.textContent = formatRupees(p.rupees);
  const ul = document.createElement("ul");
  for (const item of p.items) {
    const i = document.createElement("li");
    i.textContent = item;
    ul.append(i);
  }
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn";
  btn.textContent = `Choose ${p.name}`;
  btn.addEventListener("click", () => {
    form.elements.package.value = p.id;
    form.hidden = false;
    $("#order-h").textContent = `Order ${p.name} (${formatRupees(p.rupees)})`;
    $("#order-name").focus();
  });
  li.append(h, amount, ul, btn);
  list.append(li);
}

function showErrors(fields = {}) {
  for (const el of form.querySelectorAll(".err")) el.textContent = "";
  for (const el of form.querySelectorAll("[aria-invalid]")) el.removeAttribute("aria-invalid");
  for (const [k, msg] of Object.entries(fields)) {
    const err = document.getElementById(`err-${k}`);
    if (err) err.textContent = typeof msg === "string" && msg.includes(" ") ? msg : "Please check this field.";
    form.elements[k]?.setAttribute?.("aria-invalid", "true");
  }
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
