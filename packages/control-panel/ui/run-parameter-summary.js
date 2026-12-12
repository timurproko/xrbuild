/** Summarize effective parameter observations; control type, not platform, decides boolean tag behavior. */
export function runParameterTags(parameters) {
  const tags = [];
  for (const parameter of parameters) {
    if (parameter.visible === false || parameter.summary === false) continue;
    if (parameter.control === 'switch') {
      if (parameter.value === true) tags.push(parameter.label);
      continue;
    }
    const labels = parameter.optionLabels ?? {};
    const label = value => Object.hasOwn(labels, value) ? labels[value] : String(value ?? '');
    const text = parameter.control === 'multi' ? parameter.value.map(label).join(', ') || parameter.emptyLabel || '' : label(parameter.value);
    if (text) tags.push(text);
  }
  return tags;
}
