// The whole tracker.
import { ExpenseForm } from './ExpenseForm.jsx'
import { ExpenseList } from './ExpenseList.jsx'
import { ExpensesProvider, useExpenses } from '../context/ExpensesContext.jsx'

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
