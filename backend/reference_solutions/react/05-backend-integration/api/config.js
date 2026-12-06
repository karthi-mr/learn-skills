// The API's base URL.

export function getApiBaseUrl() {
  return import.meta.env.VITE_API_URL || '/api';
}
