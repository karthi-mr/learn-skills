// Retrying with back-off.
import { sleep } from './timing.js'

export async function retry(fn, { retries = 3, base = 10, shouldRetry = () => true } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn(attempt);
    } catch (err) {
      if (attempt >= retries || !shouldRetry(err)) throw err;
      await sleep(base * 2 ** attempt);
    }
  }
}
