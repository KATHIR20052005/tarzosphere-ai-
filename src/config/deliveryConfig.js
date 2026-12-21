/**
 * Centralized delivery & shipping configuration for TarzoSphere.
 * Single source of truth used across Homepage, Product Details, Cart, Checkout,
 * Order Summary, promotional banners, and JR AI Assistant.
 */
export const FREE_SHIPPING_THRESHOLD_INR = 2000;
export const STANDARD_SHIPPING_FEE_INR = 30;
export const RETURN_WINDOW_DAYS = 30;

/**
 * Calculate applicable INR delivery charge from the actual cart subtotal (INR).
 */
export function calculateDeliveryChargeInr(subtotalInr) {
  const safeSubtotal = Math.max(0, Math.round(Number(subtotalInr) || 0));
  if (safeSubtotal === 0 || safeSubtotal >= FREE_SHIPPING_THRESHOLD_INR) {
    return 0;
  }
  return STANDARD_SHIPPING_FEE_INR;
}

/**
 * Calculate how much more (INR) the shopper needs to unlock free delivery.
 */
export function getRemainingForFreeDeliveryInr(subtotalInr) {
  const safeSubtotal = Math.max(0, Math.round(Number(subtotalInr) || 0));
  return Math.max(0, FREE_SHIPPING_THRESHOLD_INR - safeSubtotal);
}

/**
 * Format Indian Rupee amount without decimals (e.g. ₹2,000).
 */
export function formatDeliveryInr(amountInr) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Math.round(Number(amountInr) || 0));
}
