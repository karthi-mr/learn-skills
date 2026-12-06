// Ranges and chunks.

export function* range(start, end, step = 1) {
  if (end === undefined) [start, end] = [0, start];
  if (step > 0) for (let i = start; i < end; i += step) yield i;
  else if (step < 0) for (let i = start; i > end; i += step) yield i;
}

export function* chunk(iterable, size) {
  let batch = [];
  for (const item of iterable) {
    batch.push(item);
    if (batch.length === size) {
      yield batch;
      batch = [];
    }
  }
  if (batch.length) yield batch;
}
