// Invitation packages as shown on /pricing (copy carried over from the cloud build).
// Display only: the server's list in worker/src/packages.ts decides the amount charged.
// web/test/packages.test.js fails if these prices drift from the server's.
export const PACKAGES = [
  {
    id: "basic",
    name: "Basic",
    rupees: 699,
    items: ["Invitation website in Telugu and English", "Countdown and venue map link", "One template, your names and dates", "Ready in 24 hours"],
  },
  {
    id: "premium",
    name: "Premium",
    rupees: 1499,
    best: true,
    items: ["Everything in Basic", "Opening animation and petals", "Photo gallery and love story", "RSVP with guest count", "Personal link for every guest"],
  },
  {
    id: "cinematic",
    name: "Cinematic",
    rupees: 2999,
    items: ["Everything in Premium", "Custom illustrated couple", "30-second invitation video for WhatsApp", "QR code for printed cards"],
  },
  {
    id: "luxury",
    name: "Luxury",
    rupees: 4999,
    items: ["Everything in Cinematic", "Custom design from scratch", "Guest list and RSVP management", "Digital album after the wedding"],
  },
];

/** "₹1,499" in the Indian grouping. */
export function formatRupees(n) {
  return "₹" + n.toLocaleString("en-IN");
}
