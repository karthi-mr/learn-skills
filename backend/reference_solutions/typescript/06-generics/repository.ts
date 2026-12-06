// A generic repository.

export function createRepository<T extends { id: string }>() {
  const items = new Map<string, T>();
  return {
    add(item: T): void {
      if (items.has(item.id)) throw new Error(`Duplicate id: ${item.id}`);
      items.set(item.id, item);
    },
    get(id: string): T | undefined {
      return items.get(id);
    },
    update(id: string, patch: Partial<Omit<T, "id">>): T {
      const current = items.get(id);
      if (!current) throw new Error(`Not found: ${id}`);
      const next: T = { ...current, ...patch, id: current.id };
      items.set(id, next);
      return next;
    },
    list(filter?: (item: T) => boolean): T[] {
      const all = [...items.values()];
      return filter ? all.filter(filter) : all;
    },
  };
}
