// Server-side price list. The browser never decides the amount.
export const PACKAGES = {
  basic: { name: 'Basic', rupees: 699 },
  premium: { name: 'Premium', rupees: 1499 },
  cinematic: { name: 'Cinematic', rupees: 2999 },
  luxury: { name: 'Luxury', rupees: 4999 }
};
export const amountPaise = id => PACKAGES[id] ? PACKAGES[id].rupees * 100 : null;
