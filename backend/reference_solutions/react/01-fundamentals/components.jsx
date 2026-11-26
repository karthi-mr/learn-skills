// Phase 1 — Profile Card & To-do UI (reference solution)

export function Avatar({ src, name, size = 64 }) {
  if (src) return <img src={src} alt={name} width={size} height={size} style={{ borderRadius: '50%' }} />;
  const initials = name.split(/\s+/).filter(Boolean).map((part) => part[0].toUpperCase()).join('');
  return (
    <div role="img" aria-label={name}
      style={{ width: size, height: size, borderRadius: '50%', display: 'grid', placeItems: 'center', background: '#7c5cff', color: '#fff', fontWeight: 700 }}>
      {initials}
    </div>
  );
}

export function SkillTag({ label, level = 'beginner' }) {
  return <span className={`tag tag-${level}`}>{label}</span>;
}

const isExternal = (href) => /^https?:\/\//.test(href);

export function ProfileCard({ name, title, avatarUrl, skills = [], links = [], children }) {
  return (
    <article className="profile-card">
      <Avatar src={avatarUrl} name={name} />
      <h2>{name}</h2>
      <p>{title}</p>
      {skills.length > 0 && (
        <ul aria-label="Skills">
          {skills.map((skill) => (
            <li key={skill.label}><SkillTag label={skill.label} level={skill.level} /></li>
          ))}
        </ul>
      )}
      {links.length > 0 && (
        <nav aria-label="Links">
          {links.map((link) =>
            isExternal(link.href) ? (
              <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer">{link.label}</a>
            ) : (
              <a key={link.href} href={link.href}>{link.label}</a>
            ),
          )}
        </nav>
      )}
      <footer>{children}</footer>
    </article>
  );
}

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

export function Greeting({ name, hour }) {
  if (!name) return <h1>Welcome!</h1>;
  const part = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
  return <h1>Good {part}, {name}!</h1>;
}

const DEMO_TODOS = [
  { id: 1, text: 'Learn JSX', done: true },
  { id: 2, text: 'Build the profile card', done: false },
];

export default function App() {
  return (
    <main>
      <Greeting name="Ada" hour={new Date().getHours()} />
      <ProfileCard name="Ada Lovelace" title="Analyst" skills={[{ label: 'Math', level: 'expert' }]}
        links={[{ label: 'GitHub', href: 'https://github.com/ada' }]}>
        <button>Contact</button>
      </ProfileCard>
      <TodoList todos={DEMO_TODOS} onToggle={(id) => console.log('toggle', id)} onDelete={(id) => console.log('delete', id)} />
    </main>
  );
}
