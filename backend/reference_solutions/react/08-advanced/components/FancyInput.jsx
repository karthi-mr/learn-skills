// An input with a ref handle.
import { useId, useImperativeHandle, useRef } from 'react'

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
