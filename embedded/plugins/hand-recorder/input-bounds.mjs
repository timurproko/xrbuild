// Measure rawJSON's pretty representation without serializing/copying untrusted input.
// Memory is O(nesting), not O(rejected payload size). Accessors and sparse arrays refuse.
export function boundedJSONSize(value, limit) {
  let bytes = 0;
  const stack = new Set();
  const require = ok => { if (!ok) throw new Error('Input JSON exceeds its bound or contains unsupported structure'); };
  require(Number.isSafeInteger(limit) && limit > 0);
  const add = count => { bytes += count; require(bytes <= limit); };
  const text = s => {
    require(s.length <= limit - bytes); add(2);
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (c === 34 || c === 92 || c === 8 || c === 9 || c === 10 || c === 12 || c === 13) add(2);
      else if (c < 32) add(6);
      else if (c < 128) add(1);
      else if (c < 2048) add(2);
      else if (c >= 0xd800 && c <= 0xdbff) {
        const next = s.charCodeAt(i + 1);
        if (next >= 0xdc00 && next <= 0xdfff) { add(4); i++; } else add(6);
      } else if (c >= 0xdc00 && c <= 0xdfff) add(6);
      else add(3);
    }
  };
  const visit = (item, depth) => {
    require(depth <= 32);
    if (typeof item === 'string') { text(item); return; }
    if (typeof item === 'number') { require(Number.isFinite(item)); add(Object.is(item, -0) ? 2 : JSON.stringify(item).length); return; }
    if (item === null || typeof item === 'boolean') { add(item === null ? 4 : item ? 4 : 5); return; }
    require(item && typeof item === 'object' && !stack.has(item));
    const array = Array.isArray(item); require(array || Object.getPrototypeOf(item) === Object.prototype);
    if (array) require(Object.getPrototypeOf(item) === Array.prototype && !Object.hasOwn(item, 'map') && !Object.hasOwn(item, 'constructor') && !Object.hasOwn(item, Symbol.iterator) && item.length <= limit - bytes);
    stack.add(item); add(1); let count = 0;
    const member = (key, descriptor) => {
      require(descriptor && Object.hasOwn(descriptor, 'value'));
      add((count++ ? 2 : 1) + 2 * (depth + 1));
      if (!array) { text(key); add(2); }
      visit(descriptor.value, depth + 1);
    };
    if (array) {
      for (let i = 0; i < item.length; i++) member(null, Object.getOwnPropertyDescriptor(item, i));
    } else {
      for (const key in item) {
        const descriptor = Object.getOwnPropertyDescriptor(item, key);
        if (descriptor?.enumerable) member(key, descriptor);
      }
    }
    if (count) add(1 + 2 * depth);
    add(1); stack.delete(item);
  };
  visit(value, 0); return bytes;
}
/**
 * A cheap answer to "does the pretty size of this `JSON.parse` result stay within `limit`?" for data that no caller could have
 * shaped: plain objects and arrays, no accessors, no cycles. It adds a ceiling for every piece (each number at most 25 bytes,
 * each string unit at most 6, each member and bracket at its depth's full indentation), so a `true` means `boundedJSONSize`
 * would also accept the value. A `false` proves nothing: the caller then measures exactly, which also gives every refusal.
 */
export function parsedJSONFits(value, limit) {
  let bound = 0;
  const walk = (item, depth) => {
    if (depth > 32) return false;
    switch (typeof item) {
      case 'string': bound += item.length * 6 + 2; return bound <= limit;
      case 'number': bound += 25; return Number.isFinite(item) && bound <= limit;
      case 'boolean': bound += 5; return true;
      case 'object': break;
      default: return false;
    }
    if (item === null) { bound += 4; return true; }
    const member = 2 + 2 * (depth + 1); bound += 3 + 2 * depth;
    if (Array.isArray(item)) {
      for (let i = 0; i < item.length; i++) { bound += member; if (!walk(item[i], depth + 1)) return false; }
    } else {
      for (const key in item) { bound += member + key.length * 6 + 4; if (!walk(item[key], depth + 1)) return false; }
    }
    return bound <= limit;
  };
  return Number.isSafeInteger(limit) && limit > 0 && walk(value, 0) && bound <= limit;
}
