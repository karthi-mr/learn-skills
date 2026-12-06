// Filters and the URL.

export const RANGES = ['7d', '30d', '90d'];

export const CHANNELS = ['all', 'organic', 'ads', 'email'];

const DEFAULTS = { range: '30d', channel: 'all' };

export function parseFilters(searchParams) {
  const range = searchParams.get('range');
  const channel = searchParams.get('channel');
  return {
    range: RANGES.includes(range) ? range : DEFAULTS.range,
    channel: CHANNELS.includes(channel) ? channel : DEFAULTS.channel,
  };
}

export function filtersToSearch(filters) {
  const params = new URLSearchParams();
  if (filters.range && filters.range !== DEFAULTS.range) params.set('range', filters.range);
  if (filters.channel && filters.channel !== DEFAULTS.channel) params.set('channel', filters.channel);
  return params.toString();
}
