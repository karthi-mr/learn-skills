// The list.
import { useState } from 'react'
import { CATEGORIES } from '../lib/expenseSchema.js'
import { useDebounce } from '../hooks/useDebounce.js'
import { useExpenses } from '../context/ExpensesContext.jsx'

export function ExpenseList() {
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
