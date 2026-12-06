// Formatting money.

export function formatRupees(cents) {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const rupees = Math.floor(abs / 100);
  const paise = String(abs % 100).padStart(2, "0");
  return `${sign}₹${rupees}.${paise}`;
}
