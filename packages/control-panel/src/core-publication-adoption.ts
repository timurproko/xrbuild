import fs from 'node:fs/promises';
import path from 'node:path';
import type { PublicationConfig } from './publication.ts';
import type { Publisher, PublicationIdentity } from './publishers.ts';

/**
 * The route each embedded core app holds on a site that already serves it. The embedded sources carry no publication
 * identity (embedded/README.md), so the identity is adopted into the selected workspace from the site's own inventory.
 * The Launcher is the site's root app (route ""), which is why a slug taken from its name would never find it.
 */
export const CORE_SITE_ROUTES: Readonly<Record<string, string>> = { 'bundled:launcher': '', 'bundled:ui-kit': 'ui-kit' };

/**
 * The publication a core app takes on from a destination's inventory, or null when the destination does not serve the
 * app's route or the app already holds that identity there. An existing choice of publisher stays; its id is replaced,
 * which also replaces one the Publish tab minted before the app was found on the site.
 */
export function adoptedPublication(current: PublicationConfig | undefined, destination: string, route: string, inventory: readonly PublicationIdentity[]): PublicationConfig | null {
  const record = inventory.find((item) => item.slug === route);
  if (!record) return null;
  const publisher = current?.publisher ?? destination;
  const routes = { ...current?.routes, [destination]: route };
  const slug = publisher === destination ? route : current?.slug ?? route;
  if (current && current.id === record.id && current.routes?.[destination] === route && current.slug === slug) return null;
  return { ...current, enabled: true, publisher, id: record.id, slug, routes };
}

/** The apps already adopted in this workspace: adoption happens once per app, never again over a later choice. */
const markerFile = (workspace: string) => path.join(workspace, '.xrb', 'state', 'core-publication-adoption.json');
async function readAdopted(workspace: string): Promise<Record<string, string>> {
  const value = JSON.parse(await fs.readFile(markerFile(workspace), 'utf8').catch(() => 'null')) as { adopted?: Record<string, string> } | null;
  return value?.adopted && typeof value.adopted === 'object' ? { ...value.adopted } : {};
}

export interface AdoptionHost {
  workspace: string;
  /** Configured publishers that can list what they already serve. */
  publishers(): Publisher[];
  /** The publication a core app holds now, or undefined; null when the app does not exist here. */
  current(projectId: string): Promise<{ publication?: PublicationConfig } | null>;
  /** Writes the publication into the app's working copy, preparing it as the first Publish save does. */
  save(projectId: string, publication: PublicationConfig): Promise<void>;
  log(message: string): void;
}

/** Gives each core app that its site already serves the identity it was published under; returns the apps it changed. */
export async function adoptCorePublications(host: AdoptionHost): Promise<string[]> {
  const adopted = await readAdopted(host.workspace), changed: string[] = [];
  const pending = Object.entries(CORE_SITE_ROUTES).filter(([id]) => !adopted[id]);
  if (!pending.length) return changed;
  const inventories: Array<{ name: string; inventory: PublicationIdentity[] }> = [];
  for (const publisher of host.publishers()) {
    try { inventories.push({ name: publisher.name, inventory: await publisher.identities!() }); }
    catch (error) { host.log(`[publication] ${publisher.name} inventory unavailable: ${(error as Error).message}`); }
  }
  for (const [projectId, route] of pending) {
    const app = await host.current(projectId);
    if (!app) continue;
    for (const { name, inventory } of inventories) {
      if (!inventory.some((item) => item.slug === route)) continue;
      const next = adoptedPublication(app.publication, name, route, inventory);
      if (next) { await host.save(projectId, next); changed.push(projectId); }
      adopted[projectId] = inventory.find((item) => item.slug === route)!.id;
      break;
    }
  }
  if (Object.keys(adopted).length) {
    await fs.mkdir(path.dirname(markerFile(host.workspace)), { recursive: true });
    await fs.writeFile(markerFile(host.workspace), JSON.stringify({ version: 1, adopted }, null, 2) + '\n');
  }
  return changed;
}
