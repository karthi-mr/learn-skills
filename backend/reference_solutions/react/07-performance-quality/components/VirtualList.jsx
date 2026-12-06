// A virtualised list.
import { useState } from 'react'
import { getVisibleRange } from '../lib/virtual.js'

export function VirtualList({ items, itemHeight, height, overscan = 3, renderItem }) {
  const [scrollTop, setScrollTop] = useState(0);
  const { start, end } = getVisibleRange(scrollTop, height, itemHeight, items.length, overscan);
  const rows = [];
  for (let index = start; index < end; index++) {
    rows.push(
      <div key={items[index].id ?? index} role="listitem"
        style={{ position: 'absolute', top: `${index * itemHeight}px`, left: 0, right: 0, height: itemHeight }}>
        {renderItem(items[index], index)}
      </div>,
    );
  }
  return (
    <div role="list" style={{ height, overflow: 'auto', position: 'relative' }}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}>
      <div style={{ height: `${items.length * itemHeight}px`, position: 'relative' }}>{rows}</div>
    </div>
  );
}
