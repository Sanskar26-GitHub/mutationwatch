export function calculateDiscount(amount: number): number {
  if (amount < 0 || !Number.isFinite(amount)) {
    throw new Error('Invalid amount');
  }

  if (amount < 1000) {
    return 0;
  }

  if (amount < 5000) {
    return Math.round((amount * 0.1) * 100) / 100;
  }

  return Math.round((amount * 0.2) * 100) / 100;
}
