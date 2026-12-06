// The cart reducer.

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
