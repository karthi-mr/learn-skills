// Number formatting.

export const fmtInt = (n) => n.toLocaleString('en-US');

export const fmtMoney = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);
