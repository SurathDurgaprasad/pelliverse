// Input validation. Every value from the browser passes through here before it reaches
// the database, Razorpay or a published page.
import { HttpError } from './http.js';
import { PACKAGES } from './packages.js';

const TEMPLATES = ['gopuram', 'mallepoolu', 'banthi'];
const LANGS = ['both', 'te', 'en'];
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;
const DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
// Control characters other than newline and tab are stripped.
const clean = s => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();

function str(v, field, { max, min = 0, required = false, multiline = false } = {}) {
  if (v === undefined || v === null || v === '') {
    if (required) throw new HttpError(400, `${field} is required.`, { field });
    return null;
  }
  if (typeof v !== 'string') throw new HttpError(400, `${field} must be text.`, { field });
  let s = clean(v);
  if (!multiline) s = s.replace(/\s+/g, ' ');
  if (required && s.length < Math.max(1, min)) throw new HttpError(400, `${field} is required.`, { field });
  if (s.length > max) throw new HttpError(400, `${field} is too long (max ${max} characters).`, { field });
  return s || null;
}

function matches(v, re, field, required = false) {
  if (v === undefined || v === null || v === '') {
    if (required) throw new HttpError(400, `${field} is required.`, { field });
    return null;
  }
  if (typeof v !== 'string' || !re.test(v)) throw new HttpError(400, `${field} has the wrong format.`, { field });
  return v;
}

export function slug(v, field = 'couple') {
  if (typeof v !== 'string' || v.length > 80 || !SLUG_RE.test(v)) throw new HttpError(400, `${field} is not a valid link name.`, { field });
  return v;
}

export function order(body) {
  if (!PACKAGES[body.package]) throw new HttpError(400, 'Choose a package.', { field: 'package' });
  const phone = str(body.phone, 'phone', { max: 20, required: true });
  if (!/^\+?[0-9 ()-]{6,20}$/.test(phone)) throw new HttpError(400, 'Enter a valid WhatsApp number.', { field: 'phone' });
  const email = str(body.email, 'email', { max: 120 });
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, 'Enter a valid email address.', { field: 'email' });
  return {
    package: body.package,
    customer_name: str(body.name, 'name', { max: 80, required: true }),
    phone, email,
    wedding_date: matches(body.weddingDate, DATE_RE, 'weddingDate'),
    note: str(body.note, 'note', { max: 500, multiline: true })
  };
}

export function rsvp(body) {
  if (body.website) throw new HttpError(400, 'Rejected.'); // honeypot field, invisible to people
  if (typeof body.coming !== 'boolean') throw new HttpError(400, 'Say whether you are coming.', { field: 'coming' });
  let people = body.coming ? Number(body.count ?? 1) : 0;
  if (!Number.isInteger(people) || people < 0 || people > 20) throw new HttpError(400, 'Number of people must be between 1 and 20.', { field: 'count' });
  if (body.coming && people < 1) people = 1;
  return {
    couple_slug: slug(body.couple),
    guest_name: str(body.name, 'name', { max: 80, required: true }),
    guest_key: body.guest ? matches(body.guest, /^[a-z0-9]{6,20}$/, 'guest') : null,
    coming: body.coming,
    people,
    message: str(body.msg, 'message', { max: 300, multiline: true })
  };
}

// The invitation settings a couple can set. Unknown keys are dropped.
export function coupleConfig(c) {
  if (!c || typeof c !== 'object' || Array.isArray(c)) throw new HttpError(400, 'config must be an object.', { field: 'config' });
  if (!TEMPLATES.includes(c.template)) throw new HttpError(400, 'Unknown template.', { field: 'template' });
  if (!LANGS.includes(c.lang)) throw new HttpError(400, 'Unknown language.', { field: 'lang' });
  return {
    template: c.template, lang: c.lang,
    brideEn: str(c.brideEn, 'brideEn', { max: 60, required: true }), brideTe: str(c.brideTe, 'brideTe', { max: 60 }),
    groomEn: str(c.groomEn, 'groomEn', { max: 60, required: true }), groomTe: str(c.groomTe, 'groomTe', { max: 60 }),
    date: matches(c.date, DATE_RE, 'date', true), time: matches(c.time, TIME_RE, 'time', true),
    haldi: matches(c.haldi, DATETIME_RE, 'haldi'), reception: matches(c.reception, DATETIME_RE, 'reception'),
    venue: str(c.venue, 'venue', { max: 120, required: true }), address: str(c.address, 'address', { max: 200, required: true }),
    story: str(c.story, 'story', { max: 1200, multiline: true }),
    guests: str(c.guests, 'guests', { max: 20000, multiline: true })
  };
}
