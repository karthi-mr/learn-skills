// A higher-order component.

export function withLoading(Component) {
  function WithLoading({ loading, ...rest }) {
    if (loading) return <p role="status">Loading…</p>;
    return <Component {...rest} />;
  }
  WithLoading.displayName = `withLoading(${Component.displayName || Component.name || 'Component'})`;
  return WithLoading;
}
