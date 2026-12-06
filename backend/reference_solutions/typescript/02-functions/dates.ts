// toDate and its overloads.

export function toDate(value: string): Date;
export function toDate(value: number): Date;
export function toDate(value: Date): Date;
export function toDate(value: null): null;
export function toDate(value: string | number | Date | null): Date | null {
  if (value === null) return null;
  const date = new Date(value instanceof Date ? value.getTime() : value);
  if (Number.isNaN(date.getTime())) throw new RangeError(`invalid date: ${String(value)}`);
  return date;
}
