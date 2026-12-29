// Server-side price list for invitation packages (carried over from the cloud build).
// The browser never decides the amount: /api/order looks the price up here.
// web/js/packages.js repeats these prices for display; a test keeps the two in step.

export const PACKAGES = {
  basic: { name: "Basic", rupees: 699 },
  premium: { name: "Premium", rupees: 1499 },
  cinematic: { name: "Cinematic", rupees: 2999 },
  luxury: { name: "Luxury", rupees: 4999 },
} as const;

export type PackageId = keyof typeof PACKAGES;
export const PACKAGE_IDS = Object.keys(PACKAGES) as PackageId[];

export function isPackageId(v: unknown): v is PackageId {
  return typeof v === "string" && Object.hasOwn(PACKAGES, v);
}

export function packagePricePaise(id: PackageId): number {
  return PACKAGES[id].rupees * 100;
}
