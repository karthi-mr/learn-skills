// TodoList.

const FILTERS = {
  all: () => true,
  active: (todo) => !todo.done,
  done: (todo) => todo.done,
};

export function TodoList({ todos = [], filter = 'all', onToggle, onDelete }) {
  const visible = todos.filter(FILTERS[filter] ?? FILTERS.all);
  const left = todos.filter((todo) => !todo.done).length;
  return (
    <section className="todo-list">
      {visible.length === 0 ? (
        <p>Nothing to show</p>
      ) : (
        <ul>
          {visible.map((todo) => (
            <li key={todo.id}>
              <input type="checkbox" checked={todo.done} aria-label={todo.text} onChange={() => onToggle(todo.id)} />
              <span style={{ textDecoration: todo.done ? 'line-through' : 'none' }}>{todo.text}</span>
              <button aria-label={`Delete ${todo.text}`} onClick={() => onDelete(todo.id)}>✕</button>
            </li>
          ))}
        </ul>
      )}
      <p>{left} {left === 1 ? 'item' : 'items'} left</p>
    </section>
  );
}
