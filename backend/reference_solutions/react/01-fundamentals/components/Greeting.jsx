// Greeting.

export function Greeting({ name, hour }) {
  if (!name) return <h1>Welcome!</h1>;
  const part = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
  return <h1>Good {part}, {name}!</h1>;
}
