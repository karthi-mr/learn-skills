// The demo app.
import { Greeting } from './components/Greeting.jsx'
import { ProfileCard } from './components/ProfileCard.jsx'
import { TodoList } from './components/TodoList.jsx'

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
