/** Data-only component-library contract. Safe to import during project discovery. */
/** Shown only while each named sibling parameter has the given value (e.g. an Accent colour only for the Accent theme). */
export type ComponentWhen = Readonly<Record<string, string>>;
export interface ComponentChoice {
  type: 'choice';
  label: string;
  options: readonly { value: string; label: string }[];
  default: string;
  when?: ComponentWhen;
}
/** A colour, stored as lowercase `#rrggbb`. */
export interface ComponentColor {
  type: 'color';
  label: string;
  default: string;
  when?: ComponentWhen;
}
export type ComponentParameter = ComponentChoice | ComponentColor;
export interface ComponentLibrary { parameters: Record<string, ComponentParameter> }
export interface ComponentConsumer {
  /**
   * Scene prop names for library parameters (parameter -> prop). Every parameter of the library is exposed to the
   * consuming app and set per app; one not listed here reaches the scene under its own name.
   */
  props: Record<string, string>;
  defaults?: Record<string, string>;
}
export type ComponentValues = Record<string, Record<string, string>>;
export interface ComponentMetadata {
  componentLibrary?: ComponentLibrary;
  componentLibraries?: Record<string, ComponentConsumer>;
  componentSettings?: ComponentValues;
}
export interface ComponentGroup {
  id: string;
  label: string;
  parameters: Record<string, ComponentParameter>;
  values: Record<string, string>;
}
const HEX = /^#[0-9a-f]{6}$/;
/** Whether `value` is a valid value of `parameter`: a declared option, or a lowercase `#rrggbb` colour. */
export function componentValueValid(parameter: ComponentParameter | undefined, value: unknown): value is string {
  if (!parameter || typeof value !== 'string') return false;
  return parameter.type === 'color' ? HEX.test(value) : parameter.options.some(o => o.value === value);
}
/** Whether a parameter is shown for the group's current values (its `when` siblings all match). */
export function componentParameterShown(parameter: ComponentParameter, values: Readonly<Record<string, string>>): boolean {
  return Object.entries(parameter.when ?? {}).every(([name, value]) => values[name] === value);
}
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const key = (value: string) => /^[a-zA-Z][a-zA-Z0-9-]{0,79}$/.test(value) && !['constructor', 'prototype', '__proto__'].includes(value);
const libraryId = (value: string) => /^(bundled|workspace):(?:archive\/)?[a-z0-9][a-z0-9-]*$/.test(value);
const text = (value: unknown): value is string => typeof value === 'string' && !!value.trim() && value.length <= 160;
const stringMap = (value: unknown) => object(value) && Object.entries(value).every(([k, v]) => key(k) && typeof v === 'string' && v.length <= 160);

export function componentMetadataErrors(value: ComponentMetadata): { field: string; message: string }[] {
  const errors: { field: string; message: string }[] = [];
  const fail = (field: string) => errors.push({ field, message: 'Invalid component parameter declaration or value' });
  if (value.componentLibrary !== undefined) {
    const library = value.componentLibrary;
    if (!object(library) || !object(library.parameters)) fail('componentLibrary');
    else for (const [name, p] of Object.entries(library.parameters)) {
      const declared = key(name) && object(p) && text(p.label) && (p.type === 'color'
        ? HEX.test(p.default)
        : p.type === 'choice' && Array.isArray(p.options) && !!p.options.length
          && !p.options.some(o => !object(o) || !text(o.value) || o.value.includes('|') || !text(o.label))
          && new Set(p.options.map(o => o.value)).size === p.options.length && p.options.some(o => o.value === p.default));
      // `when` names other parameters of this library with one of their valid values.
      const when = p?.when === undefined || object(p.when) && Object.entries(p.when).every(([sibling, value]) =>
        sibling !== name && componentValueValid(library.parameters[sibling], value));
      if (!declared || !when) fail(`componentLibrary.parameters.${name}`);
    }
  }
  if (value.componentLibraries !== undefined) {
    if (!object(value.componentLibraries)) fail('componentLibraries');
    else for (const [id, consumer] of Object.entries(value.componentLibraries)) {
      if (!libraryId(id) || !object(consumer) || !stringMap(consumer.props) || Object.values(consumer.props).some(v => !key(v))
        || consumer.defaults !== undefined && !stringMap(consumer.defaults)) fail(`componentLibraries.${id}`);
    }
  }
  if (value.componentSettings !== undefined) {
    if (!object(value.componentSettings)) fail('componentSettings');
    else for (const [id, values] of Object.entries(value.componentSettings)) if (!libraryId(id) || !stringMap(values)) fail(`componentSettings.${id}`);
  }
  return errors;
}

/** Explicit origin-qualified references only; no executable imports or name fallback. */
export function resolveComponentGroups(consumer: ComponentMetadata, libraries: ReadonlyMap<string, { name: string; componentLibrary?: ComponentLibrary }>): ComponentGroup[] {
  if (componentMetadataErrors(consumer).length) return [];
  return Object.entries(consumer.componentLibraries ?? {}).flatMap(([id, reference]) => {
    const library = libraries.get(id);
    if (!library?.componentLibrary || componentMetadataErrors(library).length) return [];
    // A consuming app gets every setting its library declares (per app); `props` only renames scene props.
    const parameters = { ...library.componentLibrary.parameters };
    if (!Object.keys(parameters).length) return [];
    const values = Object.fromEntries(Object.entries(parameters).map(([name, p]) => {
      const selected = consumer.componentSettings?.[id]?.[name] ?? reference.defaults?.[name] ?? p.default;
      return [name, componentValueValid(p, selected) ? selected : p.default];
    }));
    return [{ id, label: library.name, parameters, values }];
  });
}

export function componentSceneProps(metadata: ComponentMetadata, values: ComponentValues): Record<string, string> {
  const props: Record<string, string> = {};
  for (const [id, reference] of Object.entries(metadata.componentLibraries ?? {})) {
    // Mapped parameters use their declared prop; any other library parameter keeps its own name.
    const names = new Set([...Object.keys(reference.props), ...Object.keys(reference.defaults ?? {}), ...Object.keys(values[id] ?? {})]);
    for (const parameter of names) {
      const value = values[id]?.[parameter] ?? reference.defaults?.[parameter];
      if (value !== undefined) props[Object.hasOwn(reference.props, parameter) ? reference.props[parameter] : parameter] = value;
    }
  }
  return props;
}
