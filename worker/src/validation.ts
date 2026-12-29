// Server-side validation. Never trust the browser: these rules are re-applied on every request.
import { isPackageId, type PackageId } from "./packages.ts";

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

// ---------- package orders (couples buying an invitation package) ----------

export const ORDER_NAME_MAX = 80;
export const ORDER_NOTE_MAX = 500;
export const ORDER_EMAIL_MAX = 120;

export interface PackageOrderInput {
  package: PackageId;
  customer_name: string;
  phone: string;
  email: string | null;
  wedding_date: string | null;
  note: string | null;
}

export type PackageOrderErrors = Partial<
  Record<"body" | "package" | "name" | "phone" | "email" | "wedding_date" | "note", string>
>;

// Control characters other than tab and newline are dropped from free text.
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function optionalText(v: unknown, max: number, singleLine: boolean): { ok: true; value: string | null } | { ok: false; error: string } {
  if (v === undefined || v === null || v === "") return { ok: true, value: null };
  if (typeof v !== "string") return { ok: false, error: "invalid" };
  let s = v.replace(CONTROL_CHARS, "").trim();
  if (singleLine) s = s.replace(/\s+/g, " ");
  if (s.length > max) return { ok: false, error: "too_long" };
  return { ok: true, value: s || null };
}

/** A real calendar date in YYYY-MM-DD form (rejects 2027-02-30). */
export function isIsoDate(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export function validatePackageOrder(
  body: unknown,
): { ok: true; value: PackageOrderInput } | { ok: false; errors: PackageOrderErrors } {
  if (typeof body !== "object" || body === null) return { ok: false, errors: { body: "invalid" } };
  const b = body as Record<string, unknown>;
  const errors: PackageOrderErrors = {};

  if (!isPackageId(b.package)) errors.package = "invalid";

  let customerName = "";
  const name = optionalText(b.name, ORDER_NAME_MAX, true);
  if (!name.ok) errors.name = name.error;
  else if (!name.value) errors.name = "required";
  else customerName = name.value;

  let phoneValue = "";
  const phone = optionalText(b.phone, 20, true);
  if (!phone.ok) errors.phone = phone.error;
  else if (!phone.value) errors.phone = "required";
  else if (!/^\+?[0-9 ()-]{6,20}$/.test(phone.value) || (phone.value.match(/\d/g) ?? []).length < 6) errors.phone = "invalid";
  else phoneValue = phone.value;

  let emailValue: string | null = null;
  const email = optionalText(b.email, ORDER_EMAIL_MAX, true);
  if (!email.ok) errors.email = email.error;
  else if (email.value && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.value)) errors.email = "invalid";
  else emailValue = email.value;

  let weddingDate: string | null = null;
  if (b.wedding_date !== undefined && b.wedding_date !== null && b.wedding_date !== "") {
    if (isIsoDate(b.wedding_date)) weddingDate = b.wedding_date;
    else errors.wedding_date = "invalid";
  }

  let noteValue: string | null = null;
  const note = optionalText(b.note, ORDER_NOTE_MAX, false);
  if (!note.ok) errors.note = note.error;
  else noteValue = note.value;

  if (Object.keys(errors).length > 0 || !isPackageId(b.package)) return { ok: false, errors };
  return {
    ok: true,
    value: { package: b.package, customer_name: customerName, phone: phoneValue, email: emailValue, wedding_date: weddingDate, note: noteValue },
  };
}
