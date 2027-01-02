// The App card's copy of the runtime's `componentOptionsOffered` and `componentValuesOffered` (the page cannot load the
// runtime): a library choice with `optionsFrom` offers only the values chosen in that several-of sibling, and the options
// the sibling does not declare, such as Detect automatically.

interface Option { value: string; label: string }
interface Parameter { type: string; default?: string; options?: readonly Option[]; optionsFrom?: string }
type Parameters = Readonly<Record<string, Parameter>>;

/** The options the parameter offers for the library's current values. */
export function offeredOptions(parameters: Parameters, name: string, values: Readonly<Record<string, string>>): readonly Option[] {
  const parameter = parameters[name], options = parameter?.options ?? [];
  const sibling = parameter?.type === 'choice' ? parameter.optionsFrom : undefined, from = sibling === undefined ? undefined : parameters[sibling];
  if (sibling === undefined || from?.type !== 'several') return options;
  const chosen = (values[sibling] ?? from.default ?? '').split('|');
  return options.filter(option => chosen.includes(option.value) || !from.options?.some(o => o.value === option.value));
}

/** The values with each choice that follows another setting kept to what it offers: one no longer offered is its default. */
export function offeredValues(parameters: Parameters, values: Readonly<Record<string, string>>): Record<string, string> {
  const kept = { ...values };
  for (const [name, parameter] of Object.entries(parameters)) {
    if (parameter.type === 'choice' && parameter.optionsFrom !== undefined && kept[name] !== undefined && parameter.default !== undefined
      && !offeredOptions(parameters, name, kept).some(option => option.value === kept[name])) kept[name] = parameter.default;
  }
  return kept;
}
