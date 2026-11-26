// Phase 8 — Advanced Component Lab (reference solution)
import { useActionState, useDeferredValue, useEffect, useId, useImperativeHandle, useOptimistic, useRef, useState, useTransition } from 'react';
import { createPortal, useFormStatus } from 'react-dom';

export function Modal({ open, onClose, title, children }) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    const dialog = dialogRef.current;
    const first = dialog?.querySelector('input, select, textarea, button, [href], [tabindex]:not([tabindex="-1"])');
    (first || dialog)?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onCloseRef.current?.(); };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (previous && typeof previous.focus === 'function') previous.focus();
    };
  }, [open]);

  if (!open) return null;
  return createPortal(
    <div className="modal-backdrop" onClick={() => onClose?.()}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <h2 id={titleId}>{title}</h2>
        {children}
        <button type="button" onClick={() => onClose?.()}>Close</button>
      </div>
    </div>,
    document.body,
  );
}

export function FancyInput({ ref, label, ...props }) {
  const inner = useRef(null);
  const id = useId();
  useImperativeHandle(ref, () => ({
    focus: () => inner.current?.focus(),
    clear: () => { if (inner.current) inner.current.value = ''; },
    getValue: () => inner.current?.value ?? '',
  }), []);
  return (
    <span>
      <label htmlFor={id}>{label}</label>
      <input id={id} ref={inner} {...props} />
    </span>
  );
}

export function withLoading(Component) {
  function WithLoading({ loading, ...rest }) {
    if (loading) return <p role="status">Loading…</p>;
    return <Component {...rest} />;
  }
  WithLoading.displayName = `withLoading(${Component.displayName || Component.name || 'Component'})`;
  return WithLoading;
}

export function MouseTracker({ children }) {
  const [pos, setPos] = useState({ x: 0, y: 0 });
  return (
    <div data-testid="tracker" onMouseMove={(e) => setPos({ x: e.clientX, y: e.clientY })}>
      {children(pos)}
    </div>
  );
}

export function LikeButton({ initialLikes = 0, onLike }) {
  const [likes, setLikes] = useState(initialLikes);
  const [optimisticLikes, addOptimistic] = useOptimistic(likes, (current, delta) => current + delta);
  const [error, setError] = useState('');
  const [, startTransition] = useTransition();

  const like = () => startTransition(async () => {
    setError('');
    addOptimistic(1);
    try {
      await onLike?.();
      startTransition(() => setLikes((l) => l + 1));
    } catch {
      setError('Could not like');
    }
  });

  return (
    <p>
      <button type="button" onClick={like}>♥ {optimisticLikes}</button>
      {error && <span role="alert">{error}</span>}
    </p>
  );
}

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

export function FilterableList({ items }) {
  const [query, setQuery] = useState('');
  const deferred = useDeferredValue(query);
  const id = useId();
  const needle = deferred.trim().toLowerCase();
  const visible = needle ? items.filter((item) => item.toLowerCase().includes(needle)) : items;
  return (
    <div>
      <label htmlFor={id}>Filter</label>
      <input id={id} value={query} onChange={(e) => setQuery(e.target.value)} />
      <ul style={{ opacity: query !== deferred ? 0.6 : 1 }}>
        {visible.map((item) => <li key={item}>{item}</li>)}
      </ul>
    </div>
  );
}

export function BarChart({ data, width = 300, height = 150 }) {
  const max = Math.max(0, ...data.map((d) => d.value));
  const band = data.length ? width / data.length : 0;
  return (
    <svg width={width} height={height} role="img" aria-label="Bar chart">
      {data.map((d, i) => {
        const h = max > 0 ? (d.value / max) * height : 0;
        return (
          <rect key={d.label} x={i * band} y={height - h} width={band} height={h} fill="currentColor">
            <title>{`${d.label}: ${d.value}`}</title>
          </rect>
        );
      })}
    </svg>
  );
}
