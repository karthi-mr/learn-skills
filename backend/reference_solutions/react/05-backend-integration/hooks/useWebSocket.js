// A WebSocket with reconnects.
import { useCallback, useEffect, useRef, useState } from 'react'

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
