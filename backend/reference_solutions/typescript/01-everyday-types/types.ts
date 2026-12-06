// Shared types and constants.

export const CATEGORIES = ["electronics", "grocery", "clothing"] as const;

export type Category = (typeof CATEGORIES)[number];

export type Product = {
  readonly sku: string;
  name: string;
  priceCents: number;
  category: Category;
  tags?: string[];
  dimensions?: [width: number, height: number, depth: number];
};

export const ORDER_STATUS = { Pending: "pending", Paid: "paid", Shipped: "shipped", Delivered: "delivered" } as const;

export type OrderStatus = (typeof ORDER_STATUS)[keyof typeof ORDER_STATUS];
