const pending = new Map<string, Set<string>>();

export const pointerFieldSaving = (id: string, field: string) => pending.get(id)?.has(field) ?? false;
export const pointerSavePending = (id: string) => pending.has(id);

export function beginPointerSave(id: string, field: string) {
  const fields = pending.get(id) ?? new Set<string>();
  if (fields.has(field)) return null;
  fields.add(field);
  pending.set(id, fields);
  return () => {
    fields.delete(field);
    if (!fields.size) pending.delete(id);
  };
}
