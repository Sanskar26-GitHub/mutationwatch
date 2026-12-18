export type ShippingType = 'standard' | 'express';

export function calculateShipping(amount: number, type: ShippingType): number {
  if (amount < 0 || !Number.isFinite(amount)) {
    throw new Error('Invalid amount');
  }

  if (type === 'express') {
    return 250;
  }

  if (type === 'standard') {
    return amount >= 2000 ? 0 : 100;
  }

  throw new Error('Unsupported shipping type');
}
