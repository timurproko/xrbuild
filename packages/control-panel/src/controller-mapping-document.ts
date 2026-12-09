import type { ControllerMapping } from '../../runtime/src/controller-mapping.ts';
import type { BakedControllerSchema } from '../../runtime/src/controller-schemas.ts';
import type { ResolvedControllerMapping } from './controller-mappings-state.ts';

/** What a headset build bakes into its page: the resolved mapping and the schema it came from. */
export interface StampedControllerMapping {
  mapping: ControllerMapping;
  schema: BakedControllerSchema;
}

export const stampedControllerMapping = (resolved: ResolvedControllerMapping): StampedControllerMapping =>
  ({ mapping: resolved.mapping, schema: { id: resolved.id, name: resolved.name, revision: resolved.revision } });

/** The build log's line for a resolved mapping; its notices follow as warnings. */
export function controllerMappingLog(resolved: ResolvedControllerMapping): string[] {
  const actions = resolved.appActions === 1 ? '1 app action' : `${resolved.appActions} app actions`;
  return [`controller mapping: ${resolved.name} (${resolved.id}), revision ${resolved.revision}, ${actions}`, ...resolved.notices.map(notice => `Warning: ${notice}`)];
}

/** JSON for an inline script: user text (schema names) can never close the script or break the line. */
const inlineJson = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

const BLOCK = /<!--app-controller-mapping--><script>[\s\S]*?<\/script><!--\/app-controller-mapping-->/g;

/** Puts the mapping block right after `<head>`, replacing an earlier one, so stamping twice changes nothing. */
export function controllerMappingDocument(html: string, stamp: StampedControllerMapping): string {
  const clean = html.replace(BLOCK, '');
  const block = `<!--app-controller-mapping--><script>globalThis.__APP_CONTROLLER_MAPPING__=${inlineJson(stamp.mapping)};globalThis.__APP_CONTROLLER_SCHEMA__=${inlineJson(stamp.schema)};</script><!--/app-controller-mapping-->`;
  return /<head(?:\s[^>]*)?>/i.test(clean) ? clean.replace(/<head(?:\s[^>]*)?>/i, head => head + block) : block + clean;
}
