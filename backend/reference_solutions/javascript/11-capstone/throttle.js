// Throttling.

export function throttle(fn, ms) {
  let waiting = false;
  let pendingArgs = null;

  const startWait = () => {
    waiting = true;
    setTimeout(() => {
      if (pendingArgs) {
        const args = pendingArgs;
        pendingArgs = null;
        fn(...args);
        startWait();
      } else {
        waiting = false;
      }
    }, ms);
  };

  return (...args) => {
    if (waiting) {
      pendingArgs = args;
      return;
    }
    fn(...args);
    startWait();
  };
}
