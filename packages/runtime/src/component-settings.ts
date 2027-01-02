/** Data-only component-library contract. Safe to import during project discovery. */
/** Shown only while each named sibling parameter has the given value (e.g. an Accent colour only for the Accent theme). */
export type ComponentWhen = Readonly<Record<string, string>>;
/**
 * `next-start`: the setting is read once when the app starts, so the panel locks it while the app runs and refuses a live
 * edit of it. Without it a setting applies at once.
 */
export type ComponentLock = 'next-start';
export interface ComponentChoice {
  type: 'choice';
  label: string;
  options: readonly { value: string; label: string }[];
  default: string;
  when?: ComponentWhen;
  lock?: ComponentLock;
  /**
   * A sibling several-of parameter whose chosen values this choice offers (a spoken language among the chosen languages).
   * An option that sibling does not declare (Detect automatically) is always offered; the default must be one, and a value
   * the sibling no longer holds reads as the default.
   */
  optionsFrom?: string;
}
/** A colour, stored as lowercase `#rrggbb`. */
export interface ComponentColor {
  type: 'color';
  label: string;
  default: string;
  when?: ComponentWhen;
  lock?: ComponentLock;
}
/** An on/off switch. Values stay strings like every library value: `on` or `off`. */
export interface ComponentToggle {
  type: 'toggle';
  label: string;
  default: 'on' | 'off';
  when?: ComponentWhen;
  lock?: ComponentLock;
}
/**
 * Several of the options at once, at least one. The value is the chosen option values joined by `|` (which no option value
 * may contain), so it stays a string on the wire and in app.json; `componentSeveralValues` reads it.
 */
export interface ComponentSeveral {
  type: 'several';
  label: string;
  options: readonly { value: string; label: string }[];
  default: string;
  when?: ComponentWhen;
  lock?: ComponentLock;
}
/**
 * A device of this computer picked by name. The panel lists the devices of `source` and stores the choice as `default` (the
 * system's own) or `device:` and the device's name, so the value stays valid when the device is unplugged and the app can say so.
 */
export interface ComponentDevice {
  type: 'device';
  label: string;
  source: 'audio-input';
  default: 'default';
  when?: ComponentWhen;
  lock?: ComponentLock;
}
/**
 * A sub-heading between settings of one library. It has no value, and no default. With `subtab: true` it is one of the
 * library's small tabs in the App card instead, holding the parameters after it up to the next such heading; it takes no
 * `when`, and a library has at most `MAX_COMPONENT_SUBTABS` of them.
 */
export interface ComponentHeading {
  type: 'heading';
  label: string;
  when?: ComponentWhen;
  subtab?: true;
}
export type ComponentParameter = ComponentChoice | ComponentColor | ComponentToggle | ComponentSeveral | ComponentDevice | ComponentHeading;
/** A parameter that holds a value (every kind but a heading). */
export type ComponentValued = Exclude<ComponentParameter, ComponentHeading>;
/**
 * Something an app cannot run without until the panel gets it ready on this computer, such as downloaded models. `id` names
 * what the panel checks (`voice-models`), `label` what Play and the App card call it, and `subtab` the heading marked
 * `subtab: true` whose small tab shows it. While it is not ready, Play is off and names it, the server refuses a run, and that
 * small tab and its section's tab carry a dot.
 */
export interface ComponentRequirement {
  id: string;
  label: string;
  subtab: string;
}
export interface ComponentLibrary {
  parameters: Record<string, ComponentParameter>;
  /** What a consuming app's App card calls the library's settings (its section and tab); the library app's name when absent. */
  label?: string;
  /** What every app that uses the library needs before it runs, at most `MAX_COMPONENT_REQUIREMENTS`. */
  required?: readonly ComponentRequirement[];
}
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
  /** The library's required items, when it declares any. */
  required?: readonly ComponentRequirement[];
}
const HEX = /^#[0-9a-f]{6}$/;
/** The most headings a library may mark `subtab: true`. */
export const MAX_COMPONENT_SUBTABS = 8;
/** The most required items a library may declare. */
export const MAX_COMPONENT_REQUIREMENTS = 8;
/** The option values a `several` value names, in the order written; empty for an empty string. */
export function componentSeveralValues(value: string): string[] { return value ? value.split('|') : []; }
/** Whether a toggle value is on. */
export const componentToggleOn = (value: string | undefined) => value === 'on';
/** Whether `value` is a valid value of `parameter`: a declared option, an on/off, a `|`-joined set of options, or a lowercase `#rrggbb` colour. */
export function componentValueValid(parameter: ComponentParameter | undefined, value: unknown): value is string {
  if (!parameter || typeof value !== 'string') return false;
  if (parameter.type === 'heading') return false;
  if (parameter.type === 'color') return HEX.test(value);
  if (parameter.type === 'toggle') return value === 'on' || value === 'off';
  if (parameter.type === 'device') return value === 'default' || value.startsWith('device:') && value.length > 'device:'.length && value.length <= 160;
  if (parameter.type === 'several') {
    const chosen = componentSeveralValues(value);
    return chosen.length > 0 && new Set(chosen).size === chosen.length && chosen.every(one => parameter.options.some(o => o.value === one));
  }
  return parameter.options.some(o => o.value === value);
}
/** Whether a parameter holds a value; a heading only titles the settings after it. */
export const componentParameterHasValue = (parameter: ComponentParameter): parameter is ComponentValued => parameter.type !== 'heading';
/** Whether the setting is read at the app's start, so a run cannot change it. */
export const componentParameterLocked = (parameter: ComponentParameter) => parameter.type !== 'heading' && parameter.lock === 'next-start';
/** The options a choice or several-of offers for the library's current values: a choice with `optionsFrom` offers only those chosen in that sibling, and those the sibling does not declare. */
export function componentOptionsOffered(parameters: Readonly<Record<string, ComponentParameter>>, name: string, values: Readonly<Record<string, string>>) {
  const parameter = parameters[name];
  if (parameter?.type !== 'choice' && parameter?.type !== 'several') return [];
  const sibling = parameter.type === 'choice' ? parameter.optionsFrom : undefined, from = sibling === undefined ? undefined : parameters[sibling];
  if (sibling === undefined || from?.type !== 'several') return parameter.options;
  const chosen = componentSeveralValues(values[sibling] ?? from.default);
  return parameter.options.filter(option => chosen.includes(option.value) || !from.options.some(o => o.value === option.value));
}
/** The values with each choice that follows another setting kept to what it offers: a value no longer offered becomes the choice's default. */
export function componentValuesOffered(parameters: Readonly<Record<string, ComponentParameter>>, values: Readonly<Record<string, string>>): Record<string, string> {
  const kept = { ...values };
  for (const [name, parameter] of Object.entries(parameters)) {
    if (parameter.type === 'choice' && parameter.optionsFrom !== undefined && kept[name] !== undefined
      && !componentOptionsOffered(parameters, name, kept).some(option => option.value === kept[name])) kept[name] = parameter.default;
  }
  return kept;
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
  let subtabs = 0;
  if (value.componentLibrary !== undefined) {
    const library = value.componentLibrary;
    if (!object(library) || !object(library.parameters) || library.label !== undefined && !text(library.label)) fail('componentLibrary');
    else {
      for (const [name, p] of Object.entries(library.parameters)) {
        // A small tab is a heading marked `subtab: true`, always shown, at most MAX_COMPONENT_SUBTABS of them.
        const subtab = !object(p) || !('subtab' in p) || p.type === 'heading' && p.subtab === true && p.when === undefined
          && ++subtabs <= MAX_COMPONENT_SUBTABS;
        const options = (o: ComponentChoice | ComponentSeveral) => Array.isArray(o.options) && !!o.options.length
          && !o.options.some(x => !object(x) || !text(x.value) || x.value.includes('|') || !text(x.label))
          && new Set(o.options.map(x => x.value)).size === o.options.length;
        const lock = p?.type === 'heading' || p?.lock === undefined || p.lock === 'next-start';
        const declared = key(name) && object(p) && text(p.label) && lock && (p.type === 'color'
          ? HEX.test(p.default)
          : p.type === 'toggle' ? p.default === 'on' || p.default === 'off'
            : p.type === 'heading' ? !('default' in p)
              : p.type === 'device' ? p.source === 'audio-input' && p.default === 'default'
              : p.type === 'several' ? options(p) && componentValueValid(p, p.default)
                : p.type === 'choice' && options(p) && p.options.some(o => o.value === p.default));
        // `when` names other parameters of this library with one of their valid values.
        const when = p?.when === undefined || object(p.when) && Object.entries(p.when).every(([sibling, value]) =>
          sibling !== name && componentValueValid(library.parameters[sibling], value));
        // `optionsFrom` is a choice's, names a sibling several-of, and its default is an option that sibling does not declare.
        const from = !object(p) || !('optionsFrom' in p) || p.type === 'choice' && typeof p.optionsFrom === 'string' && p.optionsFrom !== name
          && library.parameters[p.optionsFrom]?.type === 'several' && Array.isArray((library.parameters[p.optionsFrom] as ComponentSeveral).options)
          && !(library.parameters[p.optionsFrom] as ComponentSeveral).options.some(o => o?.value === p.default);
        if (!declared || !when || !subtab || !from) fail(`componentLibrary.parameters.${name}`);
      }
      // Each required item has its own id and names one of the library's small tabs.
      const required = library.required;
      const smallTab = (name: unknown) => typeof name === 'string' && Object.hasOwn(library.parameters, name)
        && library.parameters[name]?.type === 'heading' && (library.parameters[name] as ComponentHeading).subtab === true;
      if (required !== undefined && (!Array.isArray(required) || required.length > MAX_COMPONENT_REQUIREMENTS
        || required.some(item => !object(item) || typeof item.id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.id) || !text(item.label) || !smallTab(item.subtab))
        || new Set(required.map(item => item.id)).size !== required.length)) fail('componentLibrary.required');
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
    const values = Object.fromEntries(Object.entries(parameters).flatMap(([name, p]) => componentParameterHasValue(p) ? [[name, p] as const] : []).map(([name, p]) => {
      const selected = consumer.componentSettings?.[id]?.[name] ?? reference.defaults?.[name] ?? p.default;
      return [name, componentValueValid(p, selected) ? selected : p.default];
    }));
    const { required } = library.componentLibrary;
    return [{ id, label: library.componentLibrary.label ?? library.name, parameters, values: componentValuesOffered(parameters, values), ...(required?.length ? { required } : {}) }];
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
