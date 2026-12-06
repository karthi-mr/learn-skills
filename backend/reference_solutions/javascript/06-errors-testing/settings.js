// Parsing settings safely.
import { AppError } from './errors.js'

export function parseSettings(text) {
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new AppError("Settings are corrupted", { code: "BAD_SETTINGS", cause: err });
  }
}
