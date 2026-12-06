// Building URLs.

export function buildUrl(base, segments = [], query = {}) {
  let url = base.replace(/\/+$/, "");
  for (const segment of segments) {
    const clean = segment.replace(/^\/+|\/+$/g, "");
    if (clean) url += "/" + encodeURIComponent(clean);
  }
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== null && value !== undefined) params.append(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}
