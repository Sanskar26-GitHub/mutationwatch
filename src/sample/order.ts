import { calculateDiscount } from './discount';
import { calculateShipping, ShippingType } from './shipping';

export interface Order {
  quantity: number;
  unitPrice: number;
}

export interface OrderSummary {
  subtotal: number;
  discount: number;
  shipping: number;
  total: number;
}

export function processOrder(order: Order, shippingType: ShippingType): OrderSummary {
  if (!Number.isInteger(order.quantity) || order.quantity <= 0) {
    throw new Error('Invalid quantity');
  }

  if (order.unitPrice <= 0 || !Number.isFinite(order.unitPrice)) {
    throw new Error('Invalid unit price');
  }

  const subtotal = order.quantity * order.unitPrice;
  const discount = calculateDiscount(subtotal);
  const discountedSubtotal = subtotal - discount;
  const shipping = calculateShipping(discountedSubtotal, shippingType);
  const total = discountedSubtotal + shipping;

  return {
    subtotal: Math.round(subtotal * 100) / 100,
    discount,
    shipping,
    total: Math.round(total * 100) / 100,
  };
}
