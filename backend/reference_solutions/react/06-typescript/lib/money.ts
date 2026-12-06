// Formatting prices.

// 7. Formatting
export type Currency = 'USD' | 'EUR';

export function formatPrice(cents: number, currency: Currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);
}
