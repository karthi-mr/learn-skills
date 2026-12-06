// The context, its provider and hook.
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer } from 'react'
import { expensesReducer, makeId } from '../state/expensesReducer.js'
import { useLocalStorage } from '../hooks/useLocalStorage.js'

const ExpensesContext = createContext(null);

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
