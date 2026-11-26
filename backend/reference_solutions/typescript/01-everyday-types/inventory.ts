// inventory.ts — reference solution.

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

const FLOW: readonly OrderStatus[] = ["pending", "paid", "shipped", "delivered"];

export function nextStatus(status: OrderStatus): OrderStatus | null {
  return FLOW[FLOW.indexOf(status) + 1] ?? null;
}

export function parseDimensions(text: string): [number, number, number] | null {
  const parts = text.split("x").map((p) => p.trim());
  if (parts.length !== 3 || parts.some((p) => !/^\d+(\.\d+)?$/.test(p))) return null;
  const [w, h, d] = parts.map(Number) as [number, number, number];
  return w > 0 && h > 0 && d > 0 ? [w, h, d] : null;
}

export function totalValue(lines: ReadonlyArray<{ product: Product; quantity: number }>): number {
  return lines.reduce((sum, { product, quantity }) => sum + product.priceCents * quantity, 0);
}

export function byCategory(products: readonly Product[]): Record<Category, Product[]> {
  const groups: Record<Category, Product[]> = { electronics: [], grocery: [], clothing: [] };
  for (const p of products) groups[p.category].push(p);
  return groups;
}

export function describe(value: unknown): string {
  if (value === null) return "null";
  if (value === undefined) return "undefined";
  if (typeof value === "string") return `string(${value.length})`;
  if (typeof value === "number") return "number";
  if (typeof value === "boolean") return "boolean";
  if (Array.isArray(value)) return `array(${value.length})`;
  if (typeof value === "object") return `object(${Object.keys(value).length})`;
  return "other";
}
