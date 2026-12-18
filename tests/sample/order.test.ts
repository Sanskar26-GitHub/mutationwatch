import { describe, it, expect } from 'vitest';
import { processOrder } from '../../src/sample/order';

describe('Order Module', () => {
  it('should process a valid order correctly', () => {
    const summary = processOrder({ quantity: 2, unitPrice: 500 }, 'standard');
    expect(summary.subtotal).toBe(1000);
    expect(summary.discount).toBe(100);
    expect(summary.shipping).toBe(100);
  });

  it('should calculate final payable amount accurately', () => {
     // Order 10 items @ 100 = 1000 subtotal. Discount 10% = 100.
     // Discounted subtotal = 900. Shipping (standard) = 100.
     // Total = 900 + 100 = 1000.
     const summary = processOrder({ quantity: 10, unitPrice: 100 }, 'standard');
     expect(summary.total).toBe(1000);
  });

  it('should throw for invalid quantity', () => {
    expect(() => processOrder({ quantity: -1, unitPrice: 100 }, 'standard')).toThrow();
  });

  it('should throw for invalid unit price', () => {
    expect(() => processOrder({ quantity: 1, unitPrice: -50 }, 'standard')).toThrow();
  });
});
