// Phase 5 — Full-Stack Chat & Upload Page (reference solution)
import { useCallback, useEffect, useRef, useState } from 'react';

export function getApiBaseUrl() {
  return import.meta.env.VITE_API_URL || '/api';
}

export function validateFile(file, { maxBytes = 5 * 1048576, accept = [] } = {}) {
  if (accept.length > 0 && !accept.includes(file.type)) return 'Unsupported file type';
  if (file.size > maxBytes) return `File is too large (max ${maxBytes / 1048576} MB)`;
  return null;
}

export function uploadFile(file, { url, onProgress } = {}) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const form = new FormData();
    form.append('file', file);
    xhr.open('POST', url);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onload = () => {
      if (xhr.status < 400) {
        try {
          resolve(xhr.responseText ? JSON.parse(xhr.responseText) : null);
        } catch (err) {
          reject(err);
        }
      } else {
        reject(new Error(`HTTP ${xhr.status}`));
      }
    };
    xhr.onerror = () => reject(new Error('Network error'));
    xhr.send(form);
  });
}

export function useCursorPagination(fetchPage) {
  const [items, setItems] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const busy = useRef(false);

  const loadMore = useCallback(async () => {
    if (busy.current || !hasMore) return;
    busy.current = true;
    setLoading(true);
    setError(null);
    try {
      const page = await fetchPage(cursor);
      setItems((prev) => [...prev, ...page.items]);
      setCursor(page.nextCursor);
      setHasMore(page.nextCursor != null);
    } catch (err) {
      setError(err);
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }, [cursor, hasMore, fetchPage]);

  return { items, loadMore, hasMore, loading, error };
}

export async function streamChat(url, body, onToken, { signal } = {}) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/plain' },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let full = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    const chunk = decoder.decode(value, { stream: true });
    if (chunk) {
      full += chunk;
      onToken(chunk);
    }
  }
  const tail = decoder.decode();
  if (tail) {
    full += tail;
    onToken(tail);
  }
  return full;
}

export function useWebSocket(url) {
  const [status, setStatus] = useState('connecting');
  const [messages, setMessages] = useState([]);
  const socket = useRef(null);

  useEffect(() => {
    const ws = new WebSocket(url);
    socket.current = ws;
    setStatus('connecting');
    ws.onopen = () => setStatus('open');
    ws.onmessage = (event) => setMessages((list) => [...list, event.data]);
    ws.onclose = () => setStatus('closed');
    return () => ws.close();
  }, [url]);

  const send = useCallback((text) => {
    const ws = socket.current;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(text);
  }, []);

  return { status, messages, send };
}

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
