// The reducer and its ids.

export function expensesReducer(state, action) {
  switch (action.type) {
    case 'added':
      return { ...state, expenses: [...state.expenses, action.expense] };
    case 'removed':
      return { ...state, expenses: state.expenses.filter((e) => e.id !== action.id) };
    case 'updated':
      return { ...state, expenses: state.expenses.map((e) => (e.id === action.id ? { ...e, ...action.changes } : e)) };
    case 'filterChanged':
      return { ...state, filter: action.filter };
    default:
      throw new Error(`Unknown action: ${action.type}`);
  }
}

let nextId = 0;

export const makeId = () => (globalThis.crypto?.randomUUID?.() ?? `e${Date.now()}-${nextId++}`);
