const TZ = "Asia/Kolkata";
const locale = (lang) => (lang === "te" ? "te-IN" : "en-IN");

export function formatEventDate(iso, lang) {
  return new Intl.DateTimeFormat(locale(lang), { timeZone: TZ, weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
}

export function formatEventTimeRange(startIso, endIso, lang) {
  const f = new Intl.DateTimeFormat(locale(lang), { timeZone: TZ, hour: "numeric", minute: "2-digit" });
  return `${f.format(new Date(startIso))} – ${f.format(new Date(endIso))}`;
}
