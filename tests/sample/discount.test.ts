import { describe, it, expect } from 'vitest';
import { calculateDiscount } from '../../src/sample/discount';

describe('Discount Module', () => {
  it('should return 0 for amounts < 1000', () => {
    expect(calculateDiscount(500)).toBe(0);
    expect(calculateDiscount(999.99)).toBe(0);
  });

  it('should apply 10% discount for amounts between 1000 and 4999.99', () => {
    expect(calculateDiscount(1000.01)).toBe(100.00);
    expect(calculateDiscount(2000)).toBe(200);
    expect(calculateDiscount(4999.99)).toBe(500);
  });

  it('should apply 20% discount for amounts >= 5000', () => {
    expect(calculateDiscount(5000)).toBe(1000);
    expect(calculateDiscount(10000)).toBe(2000);
  });

  it('should throw for invalid inputs', () => {
    expect(() => calculateDiscount(-1)).toThrow();
  });
});
