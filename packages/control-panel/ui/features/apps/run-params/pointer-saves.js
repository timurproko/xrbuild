const pending = new Map();

export const pointerFieldSaving = (id, field) => pending.get(id)?.has(field) ?? false;
export const pointerSavePending = (id) => pending.has(id);

export function beginPointerSave(id, field) {
  const fields = pending.get(id) ?? new Set();
  if (fields.has(field)) return null;
  fields.add(field);
  pending.set(id, fields);
  return () => {
    fields.delete(field);
    if (!fields.size) pending.delete(id);
  };
}
