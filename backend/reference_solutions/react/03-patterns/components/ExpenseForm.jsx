// The form.
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { CATEGORIES, expenseSchema } from '../lib/expenseSchema.js'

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
