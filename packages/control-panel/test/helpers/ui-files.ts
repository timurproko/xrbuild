import fs from 'node:fs/promises';
import path from 'node:path';
import type { ServerResponse } from 'node:http';
import { isUiModule, serveUiModule, serveVendorModule } from '../../src/ui-modules.ts';

/** What a fixture page needs, in its head, to load a panel module that imports React (the panel's index.html has the same map). */
export const IMPORT_MAP = '<script type="importmap">{"imports":{"react":"/vendor/react.js","react/jsx-runtime":"/vendor/react-jsx-runtime.js","react-dom":"/vendor/react-dom.js","react-dom/client":"/vendor/react-dom-client.js"}}</script>';

const TYPES: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };

/**
 * Serves one file of the panel's ui folder to a fixture page as the panel does: .ts and .tsx as JavaScript, React from
 * /vendor/, everything else as stored. A path outside the folder is 404.
 */
export async function serveUiFile(res: ServerResponse, ui: string, pathname: string): Promise<void> {
  if (pathname.startsWith('/vendor/') && await serveVendorModule(res, pathname.slice('/vendor/'.length))) return;
  const file = path.resolve(ui, '.' + pathname);
  if (!file.startsWith(ui + path.sep)) { res.writeHead(404).end(); return; }
  if (isUiModule(pathname)) { await serveUiModule(res, ui, pathname); return; }
  res.setHeader('content-type', TYPES[path.extname(file)] ?? 'text/css');
  res.end(await fs.readFile(file));
}
