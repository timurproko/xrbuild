/**
 * Each microphone's name as the list shows it: the name in its first brackets, without the kind before it or the code after
 * it ("Microphone (Elgato Wave:3 MK.2) (0fd9:00ca)" reads "Elgato Wave:3 MK.2"). Brackets inside that name stay, and a
 * bracket joined to a word, as in "Realtek(R)", opens no name. A name without brackets reads whole, and names that would
 * read the same read whole, so they can be told apart.
 */
export function shortDeviceNames(names: string[]): Record<string, string> {
  const short = new Map(names.map(name => [name, bracketed(name) ?? name]));
  const count = new Map<string, number>();
  for (const label of short.values()) count.set(label, (count.get(label) ?? 0) + 1);
  return Object.fromEntries(names.map(name => { const label = short.get(name)!; return [name, count.get(label)! > 1 ? name : label]; }));
}

/** The text of a name's first bracketed part, or null where it has none. */
function bracketed(name: string): string | null {
  const chars = [...name], start = chars.findIndex((char, index) => char === '(' && (index === 0 || /\s/.test(chars[index - 1])));
  if (start < 0) return null;
  for (let index = start, depth = 0; index < chars.length; index++) {
    if (chars[index] === '(') depth++;
    else if (chars[index] === ')' && --depth === 0) return chars.slice(start + 1, index).join('').trim() || null;
  }
  return null;
}
