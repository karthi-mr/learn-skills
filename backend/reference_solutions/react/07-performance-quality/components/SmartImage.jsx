// A lazy, responsive image.
import { useState } from 'react'

export function SmartImage({ src, alt, width, height, fallbackSrc }) {
  const [current, setCurrent] = useState(src);
  const [failed, setFailed] = useState(false);
  return (
    <img src={current} alt={alt} width={width} height={height} loading="lazy" decoding="async"
      onError={() => {
        if (!failed && fallbackSrc) {
          setFailed(true);
          setCurrent(fallbackSrc);
        }
      }} />
  );
}
