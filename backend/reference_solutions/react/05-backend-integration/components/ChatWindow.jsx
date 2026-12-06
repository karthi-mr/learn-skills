// The chat window.
import { useEffect, useRef, useState } from 'react'
import { streamChat } from '../api/streamChat.js'

export function ChatWindow({ chatUrl = '/api/chat' }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const controller = useRef(null);

  useEffect(() => () => controller.current?.abort(), []);

  const appendToLast = (chunk) =>
    setMessages((list) => list.map((m, i) => (i === list.length - 1 ? { ...m, text: m.text + chunk } : m)));

  async function handleSubmit(event) {
    event.preventDefault();
    const message = input.trim();
    if (!message || streaming) return;
    setInput('');
    setMessages((list) => [...list, { id: crypto.randomUUID(), role: 'user', text: message }, { id: crypto.randomUUID(), role: 'assistant', text: '' }]);
    controller.current = new AbortController();
    setStreaming(true);
    try {
      await streamChat(chatUrl, { message }, appendToLast, { signal: controller.current.signal });
    } catch (err) {
      if (err.name !== 'AbortError') appendToLast(`\n⚠️ ${err.message}`);
    } finally {
      setStreaming(false);
    }
  }

  return (
    <section className="chat">
      <ol className="messages">
        {messages.map((m) => (
          <li key={m.id} data-role={m.role}>{m.text}</li>
        ))}
      </ol>
      <form onSubmit={handleSubmit}>
        <label htmlFor="chat-input">Message</label>
        <input id="chat-input" value={input} onChange={(e) => setInput(e.target.value)} disabled={streaming} />
        {streaming ? (
          <button type="button" onClick={() => controller.current?.abort()}>Stop</button>
        ) : (
          <button type="submit">Send</button>
        )}
      </form>
    </section>
  );
}
