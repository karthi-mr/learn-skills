// Which rows are visible.

export function getVisibleRange(scrollTop, viewportHeight, itemHeight, count, overscan = 3) {
  const first = Math.floor(scrollTop / itemHeight);
  const last = Math.ceil((scrollTop + viewportHeight) / itemHeight);
  return {
    start: Math.max(0, first - overscan),
    end: Math.min(count, last + overscan),
  };
}
