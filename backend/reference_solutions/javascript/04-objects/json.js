// Safe JSON parsing.

export function parseJson(text, fallback = null) {
  try {
    return JSON.parse(text, (key, value) =>
      key.endsWith("At") && typeof value === "string" && !Number.isNaN(Date.parse(value)) ? new Date(value) : value
    );
  } catch {
    return fallback;
  }
}
