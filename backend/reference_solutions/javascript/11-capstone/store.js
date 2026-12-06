// A state store with subscribers.

export function createStore(reducer, initialState) {
  let state = initialState;
  const listeners = new Set();

  function dispatch(action) {
    if (action === null || typeof action !== "object" || typeof action.type !== "string") {
      throw new TypeError("Actions must be objects with a string type");
    }
    state = reducer(state, action);
    for (const listener of [...listeners]) {
      try {
        listener(state, action);
      } catch (err) {
        console.error("listener failed:", err);
      }
    }
    return action;
  }

  dispatch({ type: "@@init" });
  return {
    getState: () => state,
    dispatch,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
