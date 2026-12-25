// Browser files are served under /rev/<revision>/ with immutable caching, so Chrome reuses them until a file changes.
// The revision is uiRevision (src/ui-revision.ts): an edit, rebuild or update gives new paths, and the HTML documents,
// which always carry the current revision, stay no-store. Pages name the paths without a build step: this module
// rewrites the document's own links and extends its import map, which also covers the absolute module imports inside
// the files (`/design-system/…`, `/sdk/…`).
export const REVISION_PREFIX = '/rev';
export const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';

/** The first path segments served from the revision path: the ui folder's own folders and the routes for files outside it. */
const FOLDERS = ['design-system', 'features', 'pages', 'services', 'shared', 'state', 'gallery', 'sdk', 'vendor', 'charts'] as const;
const FOLDER = FOLDERS.join('|');

/** `/rev/<16 hex>/<folder>/…` split into its revision and the ordinary path, or null for any other path. HTML never matches: documents are not cached. */
export function revisionRoute(pathname: string): { revision: string; path: string } | null {
  const match = new RegExp(`^${REVISION_PREFIX}/([0-9a-f]{16})(/(?:${FOLDER})/.*[^/])$`).exec(pathname);
  return match && !/\.html?$/i.test(match[2]!) ? { revision: match[1]!, path: match[2]! } : null;
}

const base = (revision: string) => `${REVISION_PREFIX}/${revision}`;
const isFolderPath = (value: string) => new RegExp(`^/(?:${FOLDER})/`).test(value);

/** The document, if it can take it, with its links to panel files moved under the revision path and one import map that maps the same folders there. */
export function revisionedDocument(html: string, revision: string): string {
  // A document that pins its inline import map by hash in a Content-Security-Policy would refuse the changed map; it keeps the ordinary paths.
  if (/http-equiv="Content-Security-Policy"/i.test(html)) return html;
  let out = html.replace(new RegExp(`(\\s(?:src|href)=")(/(?:${FOLDER})/)`, 'g'), `$1${base(revision)}$2`);
  const folders = Object.fromEntries(FOLDERS.map(name => [`/${name}/`, `${base(revision)}/${name}/`]));
  const existing = /<script type="importmap">([\s\S]*?)<\/script>/.exec(out);
  if (existing) {
    const map = JSON.parse(existing[1]!) as { imports?: Record<string, string> };
    const imports = Object.fromEntries(Object.entries(map.imports ?? {}).map(([key, value]) => [key, isFolderPath(value) ? base(revision) + value : value]));
    return out.replace(existing[0], () => `<script type="importmap">${JSON.stringify({ ...map, imports: { ...folders, ...imports } })}</script>`);
  }
  // An import map after the first module script is ignored, so it goes first in the head.
  return out.replace(/<head>/i, () => `<head>\n  <script type="importmap">${JSON.stringify({ imports: folders })}</script>`);
}
