// Server-side validation. Never trust the browser: these rules are re-applied on every request.

export const MEAL_OPTIONS = ["veg", "non_veg", "jain"] as const;
export type Meal = (typeof MEAL_OPTIONS)[number];
export const MESSAGE_MAX = 500;
export const GIFT_MIN_RUPEES = 101;
export const GIFT_MAX_RUPEES = 100000;

export interface RsvpInput {
  attending: boolean;
  headcount: number;
  meal: Meal | null;
  message: string;
}

export type RsvpErrors = Partial<Record<"body" | "attending" | "headcount" | "meal" | "message", string>>;

export function validateRsvp(
  body: unknown,
  allowedCount: number,
): { ok: true; value: RsvpInput } | { ok: false; errors: RsvpErrors } {
  if (typeof body !== "object" || body === null) return { ok: false, errors: { body: "invalid" } };
  const b = body as Record<string, unknown>;
  const errors: RsvpErrors = {};

  if (typeof b.attending !== "boolean") errors.attending = "required";

  let message = "";
  if (b.message !== undefined && b.message !== null) {
    if (typeof b.message !== "string") errors.message = "invalid";
    else {
      message = b.message.trim();
      if (message.length > MESSAGE_MAX) errors.message = "too_long";
    }
  }

  let headcount = 0;
  let meal: Meal | null = null;
  if (b.attending === true) {
    const h = b.headcount;
    if (typeof h !== "number" || !Number.isInteger(h) || h < 1) errors.headcount = "invalid";
    else if (h > allowedCount) errors.headcount = "exceeds_allowed";
    else headcount = h;

    if (typeof b.meal !== "string" || !(MEAL_OPTIONS as readonly string[]).includes(b.meal)) errors.meal = "invalid";
    else meal = b.meal as Meal;
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { attending: b.attending as boolean, headcount, meal, message } };
}

export function validateGiftAmount(amount: unknown): { ok: true; rupees: number } | { ok: false } {
  if (typeof amount !== "number" || !Number.isInteger(amount)) return { ok: false };
  if (amount < GIFT_MIN_RUPEES || amount > GIFT_MAX_RUPEES) return { ok: false };
  return { ok: true, rupees: amount };
}

/** Guest tokens are 32 base64url characters (24 random bytes). Anything else is rejected early. */
export function isPlausibleToken(token: unknown): token is string {
  return typeof token === "string" && /^[A-Za-z0-9_-]{32}$/.test(token);
}
