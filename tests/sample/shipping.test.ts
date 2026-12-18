import { describe, it, expect } from 'vitest';
import { calculateShipping } from '../../src/sample/shipping';

describe('Shipping Module', () => {
  it('should return 0 for standard shipping orders >= 2000', () => {
    expect(calculateShipping(2000, 'standard')).toBe(0);
    expect(calculateShipping(5000, 'standard')).toBe(0);
  });

  it('should return 100 for standard shipping orders < 2000', () => {
    expect(calculateShipping(0, 'standard')).toBe(100);
    expect(calculateShipping(1999.99, 'standard')).toBe(100);
  });

  it('should return 250 for express shipping regardless of amount', () => {
    expect(calculateShipping(0, 'express')).toBe(250);
    expect(calculateShipping(5000, 'express')).toBe(250);
  });

  it('should throw for invalid inputs', () => {
    expect(() => calculateShipping(-1, 'standard')).toThrow();
  });
});
