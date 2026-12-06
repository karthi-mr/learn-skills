// Optimistic likes.
import { useOptimistic, useState, useTransition } from 'react'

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
