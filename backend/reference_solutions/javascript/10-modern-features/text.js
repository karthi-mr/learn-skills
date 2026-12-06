// Hashtags.

export function extractHashtags(text) {
  const tags = [...text.matchAll(/#([\p{L}\p{N}_]+)/gu)].map((m) => m[1].toLowerCase());
  return [...new Set(tags)];
}
