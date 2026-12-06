// A form with an action and its submit button.
import { useActionState, useId } from 'react'
import { useFormStatus } from 'react-dom'

function SubmitButton() {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending}>{pending ? 'Subscribing…' : 'Subscribe'}</button>;
}

export function NewsletterForm({ subscribe }) {
  const id = useId();
  const [state, formAction] = useActionState(async (_previous, formData) => {
    const email = String(formData.get('email') ?? '');
    try {
      await subscribe(email);
      return { ok: true, message: `Subscribed ${email}!` };
    } catch (err) {
      return { ok: false, message: err?.message || 'Something went wrong' };
    }
  }, { ok: null, message: '' });

  return (
    <form action={formAction}>
      <label htmlFor={id}>Email</label>
      <input id={id} name="email" type="email" />
      <SubmitButton />
      {state.message && <p role={state.ok ? 'status' : 'alert'}>{state.message}</p>}
    </form>
  );
}
