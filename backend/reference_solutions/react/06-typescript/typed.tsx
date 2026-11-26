// Phase 6 — Typed Component Kit (reference solution)
import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import { z } from 'zod';

// 1. Button
export type ButtonVariant = 'primary' | 'secondary' | 'danger';
export type ButtonSize = 'sm' | 'md';
export type ButtonProps = ComponentProps<'button'> & { variant?: ButtonVariant; size?: ButtonSize };

export function Button({ variant = 'primary', size = 'md', className, ...rest }: ButtonProps) {
  const classes = ['btn', `btn-${variant}`, `btn-${size}`, className].filter(Boolean).join(' ');
  return <button className={classes} {...rest} />;
}

// 2. Generic List
export type ListProps<T> = {
  items: T[];
  getKey: (item: T) => string | number;
  renderItem: (item: T) => ReactNode;
  empty?: ReactNode;
};

export function List<T>({ items, getKey, renderItem, empty = <p>No items</p> }: ListProps<T>) {
  if (items.length === 0) return <>{empty}</>;
  return (
    <ul>
      {items.map((item) => (
        <li key={getKey(item)}>{renderItem(item)}</li>
      ))}
    </ul>
  );
}

// 3. Validated API types
export const userSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1),
  email: z.string().email(),
  role: z.enum(['admin', 'member']),
});
export type User = z.infer<typeof userSchema>;

export function parseUser(data: unknown): User {
  return userSchema.parse(data);
}

// 4. Derived types
export type UserPreview = Pick<User, 'id' | 'name'>;
export type UserUpdate = Partial<Omit<User, 'id'>>;

// 5. Generic fetch hook
export type FetchState<T> =
  | { status: 'loading' }
  | { status: 'success'; data: T }
  | { status: 'error'; error: Error };

export function useFetch<T>(url: string, parse: (raw: unknown) => T): FetchState<T> {
  const [state, setState] = useState<FetchState<T>>({ status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading' });
    (async () => {
      try {
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const raw: unknown = await res.json();
        const data = parse(raw);
        if (!controller.signal.aborted) setState({ status: 'success', data });
      } catch (err: unknown) {
        if (controller.signal.aborted) return;
        setState({ status: 'error', error: err instanceof Error ? err : new Error(String(err)) });
      }
    })();
    return () => controller.abort();
  }, [url, parse]);

  return state;
}

// 6. Reducer with a discriminated union
export type CartItem = { id: string; name: string; price: number; qty: number };
export type CartAction =
  | { type: 'add'; item: Omit<CartItem, 'qty'> }
  | { type: 'remove'; id: string }
  | { type: 'setQty'; id: string; qty: number };

export function cartReducer(state: CartItem[], action: CartAction): CartItem[] {
  switch (action.type) {
    case 'add': {
      const exists = state.some((i) => i.id === action.item.id);
      return exists
        ? state.map((i) => (i.id === action.item.id ? { ...i, qty: i.qty + 1 } : i))
        : [...state, { ...action.item, qty: 1 }];
    }
    case 'remove':
      return state.filter((i) => i.id !== action.id);
    case 'setQty':
      return action.qty < 1
        ? state.filter((i) => i.id !== action.id)
        : state.map((i) => (i.id === action.id ? { ...i, qty: action.qty } : i));
    default: {
      const unreachable: never = action;
      return unreachable;
    }
  }
}

// 7. Formatting
export type Currency = 'USD' | 'EUR';

export function formatPrice(cents: number, currency: Currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);
}
