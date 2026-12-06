// A list filtered with a transition.
import { useDeferredValue, useId, useState } from 'react'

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
