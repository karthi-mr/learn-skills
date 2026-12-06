// People: ages, names.
import type { Person } from './types'

export function parseAge(input: string): number | null {
  const trimmed = input.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const age = Number(trimmed);
  return age <= 150 ? age : null;
}

export function fullName(person: Person): string {
  const middle = person.middle ? `${person.middle[0]!.toUpperCase()}.` : "";
  return [person.first, middle, person.last].filter(Boolean).join(" ");
}
