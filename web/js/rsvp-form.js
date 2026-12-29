// Client-side RSVP validation. Mirrors worker/src/validation.ts; the server re-checks everything.
export const MEALS = ["veg", "non_veg", "jain"];
export const MESSAGE_MAX = 500;

/** values: raw form strings. Returns { field: i18nKey } for each problem. */
export function validateRsvpForm(values, allowedCount) {
  const errors = {};
  if (values.attending !== "yes" && values.attending !== "no") errors.attending = "err.attending";
  if (values.attending === "yes") {
    const raw = String(values.headcount ?? "").trim();
    const n = Number(raw);
    if (!/^\d+$/.test(raw) || n < 1) errors.headcount = "err.headcount";
    else if (n > allowedCount) errors.headcount = "err.headcount_max";
    if (!MEALS.includes(values.meal)) errors.meal = "err.meal";
  }
  if (String(values.message ?? "").trim().length > MESSAGE_MAX) errors.message = "err.message";
  return errors;
}

export function toPayload(token, values) {
  const attending = values.attending === "yes";
  return {
    token,
    attending,
    headcount: attending ? Number(values.headcount) : 0,
    meal: attending ? values.meal : null,
    message: String(values.message ?? "").trim(),
  };
}
