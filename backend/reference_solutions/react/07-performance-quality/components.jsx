// Phase 7 — Fast, Accessible & Tested Components (reference solution)
import { lazy, Suspense, useId, useMemo, useRef, useState } from 'react';

export function getVisibleRange(scrollTop, viewportHeight, itemHeight, count, overscan = 3) {
  const first = Math.floor(scrollTop / itemHeight);
  const last = Math.ceil((scrollTop + viewportHeight) / itemHeight);
  return {
    start: Math.max(0, first - overscan),
    end: Math.min(count, last + overscan),
  };
}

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

export function LazyPanel({ loader, fallback = <p role="status">Loading…</p>, ...props }) {
  const Component = useMemo(() => lazy(loader), [loader]);
  return (
    <Suspense fallback={fallback}>
      <Component {...props} />
    </Suspense>
  );
}

export function Tabs({ tabs, defaultIndex = 0, label }) {
  const [active, setActive] = useState(defaultIndex);
  const refs = useRef([]);
  const base = useId();

  function select(index) {
    const next = (index + tabs.length) % tabs.length;
    setActive(next);
    refs.current[next]?.focus();
  }

  function onKeyDown(event) {
    const targets = { ArrowRight: active + 1, ArrowLeft: active - 1, Home: 0, End: tabs.length - 1 };
    if (event.key in targets) {
      event.preventDefault();
      select(targets[event.key]);
    }
  }

  return (
    <div>
      <div role="tablist" aria-label={label} onKeyDown={onKeyDown}>
        {tabs.map((tab, i) => (
          <button key={tab.id} type="button" role="tab" ref={(el) => (refs.current[i] = el)}
            id={`${base}-tab-${tab.id}`} aria-controls={`${base}-panel-${tab.id}`}
            aria-selected={i === active} tabIndex={i === active ? 0 : -1} onClick={() => setActive(i)}>
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab, i) => (
        <div key={tab.id} role="tabpanel" id={`${base}-panel-${tab.id}`} aria-labelledby={`${base}-tab-${tab.id}`}
          hidden={i !== active} tabIndex={0}>
          {tab.content}
        </div>
      ))}
    </div>
  );
}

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
