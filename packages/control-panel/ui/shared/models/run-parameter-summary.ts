export interface RunParameterSummary {
  control: string;
  label: string;
  value: unknown;
  visible?: boolean;
  summary?: boolean;
  offLabel?: string;
  optionLabels?: Record<string, string>;
}

/**
 * Summarize effective parameter observations; control type, not platform, decides boolean tag behavior. A tag names
 * only something selected: an empty multi-select tags nothing, and an off switch tags its `offLabel` when it declares
 * one (its off position is itself a choice, as 2D's off is 3D), else nothing.
 */
export function runParameterTags(parameters: readonly RunParameterSummary[]): string[] {
  const tags: string[] = [];
  for (const parameter of parameters) {
    if (parameter.visible === false || parameter.summary === false) continue;
    if (parameter.control === 'switch') {
      const text = parameter.value === true ? parameter.label : parameter.offLabel;
      if (text) tags.push(text);
      continue;
    }
    const labels = parameter.optionLabels ?? {};
    const label = (value: unknown): string => Object.hasOwn(labels, String(value)) ? labels[String(value)]! : String(value ?? '');
    const text = parameter.control === 'multi' ? (parameter.value as unknown[]).map(label).join(', ') : label(parameter.value);
    if (text) tags.push(text);
  }
  return tags;
}
