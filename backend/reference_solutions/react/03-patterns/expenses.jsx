// Phase 3 — Expense Tracker (reference solution)
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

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

export function useLocalStorage(key, initialValue) {
  const [value, setValue] = useState(() => {
    try {
      const raw = window.localStorage.getItem(key);
      return raw === null ? initialValue : JSON.parse(raw);
    } catch {
      return initialValue;
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage unavailable */
    }
  }, [key, value]);
  return [value, setValue];
}

export function useDebounce(value, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}

const ExpensesContext = createContext(null);
let nextId = 0;
const makeId = () => (globalThis.crypto?.randomUUID?.() ?? `e${Date.now()}-${nextId++}`);

export function ExpensesProvider({ children, initialExpenses = [], storageKey = 'expenses' }) {
  const [stored, setStored] = useLocalStorage(storageKey, { expenses: initialExpenses, filter: 'all' });
  const [state, dispatch] = useReducer(expensesReducer, stored);

  useEffect(() => {
    setStored(state);
  }, [state, setStored]);

  const addExpense = useCallback((expense) => dispatch({ type: 'added', expense: { ...expense, id: makeId() } }), []);
  const removeExpense = useCallback((id) => dispatch({ type: 'removed', id }), []);
  const updateExpense = useCallback((id, changes) => dispatch({ type: 'updated', id, changes }), []);
  const setFilter = useCallback((filter) => dispatch({ type: 'filterChanged', filter }), []);

  const value = useMemo(() => {
    const visible = state.filter === 'all' ? state.expenses : state.expenses.filter((e) => e.category === state.filter);
    const total = visible.reduce((sum, e) => sum + Number(e.amount), 0);
    return { expenses: state.expenses, filter: state.filter, visible, total, addExpense, removeExpense, updateExpense, setFilter };
  }, [state, addExpense, removeExpense, updateExpense, setFilter]);

  return <ExpensesContext value={value}>{children}</ExpensesContext>;
}

export function useExpenses() {
  const ctx = useContext(ExpensesContext);
  if (!ctx) throw new Error('useExpenses must be used within ExpensesProvider');
  return ctx;
}

const CATEGORIES = ['food', 'transport', 'fun'];

const expenseSchema = z.object({
  description: z.string().trim().min(2, 'Description is too short'),
  amount: z.coerce.number({ invalid_type_error: 'Amount must be a number' }).positive('Amount must be positive'),
  category: z.enum(CATEGORIES),
});

export function ExpenseForm({ onSubmit }) {
  const { register, handleSubmit, reset, formState: { errors } } = useForm({
    resolver: zodResolver(expenseSchema),
    defaultValues: { description: '', amount: '', category: 'food' },
  });

  const onValid = (data) => {
    onSubmit(data);
    reset();
  };

  return (
    <form onSubmit={handleSubmit(onValid)} noValidate>
      <label htmlFor="exp-desc">Description</label>
      <input id="exp-desc" {...register('description')} aria-invalid={!!errors.description} />
      {errors.description && <p role="alert">{errors.description.message}</p>}

      <label htmlFor="exp-amount">Amount</label>
      <input id="exp-amount" inputMode="decimal" {...register('amount')} aria-invalid={!!errors.amount} />
      {errors.amount && <p role="alert">{errors.amount.message}</p>}

      <label htmlFor="exp-cat">Category</label>
      <select id="exp-cat" {...register('category')}>
        {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
      </select>

      <button type="submit">Add expense</button>
    </form>
  );
}

function ExpenseList() {
  const { visible, total, filter, setFilter, removeExpense } = useExpenses();
  const [search, setSearch] = useState('');
  const q = useDebounce(search, 250).toLowerCase();
  const shown = visible.filter((e) => e.description.toLowerCase().includes(q));
  return (
    <section>
      <label htmlFor="exp-filter">Filter</label>
      <select id="exp-filter" value={filter} onChange={(e) => setFilter(e.target.value)}>
        <option value="all">all</option>
        {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
      </select>
      <input aria-label="Search expenses" value={search} onChange={(e) => setSearch(e.target.value)} />
      <ul>
        {shown.map((e) => (
          <li key={e.id}>
            {e.description} — {e.amount.toFixed(2)} ({e.category}){' '}
            <button aria-label={`Remove ${e.description}`} onClick={() => removeExpense(e.id)}>✕</button>
          </li>
        ))}
      </ul>
      <p>Total: {total.toFixed(2)}</p>
    </section>
  );
}

function TrackerBody() {
  const { addExpense } = useExpenses();
  return (
    <>
      <ExpenseForm onSubmit={addExpense} />
      <ExpenseList />
    </>
  );
}

export default function ExpenseTracker() {
  return (
    <ExpensesProvider>
      <h1>Expenses</h1>
      <TrackerBody />
    </ExpensesProvider>
  );
}
