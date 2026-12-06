// The theme (satisfies).

export type Theme = { colors: Record<string, `#${string}`>; radius: Record<string, number> };

export const THEME = {
  colors: { primary: "#3178c6", danger: "#e11d48" },
  radius: { sm: 4, lg: 12 },
} as const satisfies Theme;
