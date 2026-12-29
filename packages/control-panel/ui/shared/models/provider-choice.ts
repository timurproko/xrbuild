/** App input kinds are independent of concrete provider names, including historical saved names. */
export function logicalInputNames(inputs: readonly (string | null | undefined)[]): string[] {
  return [...new Set(inputs.filter((name): name is string => !!name && name !== 'none').map(name => name === 'mouse' || name === 'keyboard' ? name : 'hand'))];
}
