// Bound the number of open filesystem operations; callers still choose deterministic digest order.
const batchSize = 16;
export async function inFileBatches<T, R>(items: readonly T[], read: (item: T) => Promise<R>): Promise<R[]> {
  const result: R[] = [];
  for (let at = 0; at < items.length; at += batchSize) result.push(...await Promise.all(items.slice(at, at + batchSize).map(read)));
  return result;
}

export async function walkFileBatches<T>(root: T, visit: (entry: T) => Promise<readonly T[]>): Promise<void> {
  const queue = [root];
  for (let at = 0; at < queue.length;) {
    const batch = queue.slice(at, at + batchSize);
    at += batch.length;
    for (const children of await Promise.all(batch.map(visit))) for (const child of children) queue.push(child);
  }
}
