import fs from 'node:fs/promises';
import path from 'node:path';
import { log } from '../../env.ts';
import { HttpError } from '../../http.ts';
import { throwIfJobCancelled, type Job, type JobContext } from '../../jobs.ts';
import type { FieldError, Manifest, Project } from '../../projects.ts';
import { packagerFor, targetOf, type PackagerDiscovery } from '../../packagers.ts';
import { discoverPublishers, normalizeReleaseCatalog, publicationUrl, publisherFor, publisherUnconfigured, readSetupStatus, releaseIdProblem, secureAppAddress, type PublicationCard, type PublicationIdentity, type Publisher, type PublisherDiscovery, type PublisherReleaseCatalog, type PublisherStatus } from '../../publishers.ts';
import { compareVersions as compareReleaseVersions, highestVersion, publicationCard, publicationIdentity, suggestedVersion, versionProblem, type PublicationConfig } from '../../publication.ts';
import { projectRunOperation, type AdmittedRunSettings } from '../../run-operation-snapshot.ts';
import type { RunAdmission } from '../packaging/contracts.ts';
import type { DeliveryAdmission, PublicationReleases, PublicationSelection, PublicationStatusEntry, PublishingPort } from './contracts.ts';

/** Deploying app output is independent of the chosen package target/platform: only an app is published. */
export function publicationTargetOf(m: Manifest): boolean {
  return m.kind === 'app';
}

/**
 * The publishing feature: Publish, activate, delete and unpublish a release, the publication status cache, and the
 * publisher accounts and prerequisites. It reaches the panel only through its port.
 */
export class PublishingService {
  /** last status and release catalog per publisher and publication (publisher \n id \n slug); see cachedStatus */
  readonly statuses = new Map<string, PublicationStatusEntry>();
  /** how many `publication-status` events this service has sent; see publicationStatusRevision */
  private statusChanges = 0;

  private readonly port: PublishingPort;

  constructor(port: PublishingPort) { this.port = port; }

  /**
   * Names the publication statuses served now; it changes with every `publication-status` event, and with the panel
   * instance. A page opens its event stream only after its first reads, so a status refresh can end and be announced
   * before it connects: the page hands back the revision its project list was read at, and a different one means it
   * missed an announcement (see the `events` route).
   */
  get publicationStatusRevision(): string {
    return `${this.instanceId}:${this.statusChanges}`;
  }

  /** The reads of every status refresh still running; a swap of plugin services waits for them. */
  statusReads(): Promise<void>[] {
    return [...this.statuses.values()].flatMap(entry => entry.refresh ? [entry.refresh] : []);
  }

  /** Forgets every status: the publishers they came from are gone or about to be replaced. */
  clearStatuses(): void { this.statuses.clear(); }

  /** A publication job ended: a status read that began before it may be stale, so the next read starts afresh. */
  publicationJobEnded(): void {
    for (const entry of this.statuses.values()) { entry.checkedMs = 0; entry.generation++; }
  }

  private get publishers(): PublisherDiscovery { return this.port.registry.publishers(); }
  private get packagers(): PackagerDiscovery { return this.port.registry.packagers(); }
  private get events() { return this.port.events; }
  private get instanceId() { return this.port.instanceId; }
  private get repo() { return this.port.repo; }
  private get workspace() { return this.port.workspace; }
  private get awaitPublicationStatus() { return this.port.seams.awaitPublicationStatus; }
  private get publicationStatusMaxAgeMs() { return this.port.seams.publicationStatusMaxAgeMs; }
  private startJob(...args: Parameters<PublishingPort['jobs']['start']>): Job { return this.port.jobs.start(...args); }
  private withPluginServices<T>(work: () => Promise<T>): Promise<T> { return this.port.pluginServices(work); }
  private prepareProject(p: Project): Promise<Project> { return this.port.projects.prepare(p); }
  private editableManifest(p: Project): Manifest { return this.port.projects.editable(p); }
  private checkEffectiveManifest(p: Project): Promise<void> { return this.port.projects.checkEffective(p); }
  private entryOf(p: Project, m: Manifest): string { return this.port.projects.entryOf(p, m); }
  private admitDelivery(p: Project, operation: 'publish', input: RunAdmission): Promise<DeliveryAdmission> { return this.port.delivery.admit(p, operation, input); }
  private deliverySelection(m: Manifest, settings: AdmittedRunSettings): Promise<PublicationSelection> { return this.port.delivery.selection(m, settings); }
  private withPublicationInputs<T>(ctx: JobContext, p: Project, m: Manifest, selection: PublicationSelection, controllers: DeliveryAdmission['controllers'] | undefined, version: string | undefined, use: (app: string) => Promise<T>): Promise<T> {
    return this.port.delivery.withInputs(ctx, p, m, selection, controllers, version, use);
  }
  private ensureBrowserBuild(p: Project, m: Manifest, ctx: JobContext, requireScriptOnStale?: boolean): Promise<void> { return this.port.delivery.ensureBrowserBuild(p, m, ctx, requireScriptOnStale); }
  private retained<T>(ctx: JobContext, result: T): Promise<T> { return this.port.retained(ctx, result); }

  publicationErrors(m: Manifest): FieldError[] {
    const publication = m.publication;
    if (!publication || !publicationTargetOf(m)) return [];
    const found = publisherFor(this.publishers, publication.publisher);
    if (!found) return [];
    return found.publisher.validate(publicationIdentity(publication)).map((error) => ({ field: `publication.${error.field}`, message: error.message }));
  }

  async publicationOf(m: Manifest | null, cachedOnly = false): Promise<{ available: boolean; publishers: Array<{ name: string; label?: string; origin: string; routePrefix?: string; releases: boolean; configured: boolean; configurationProblem?: string; settingsModule?: string }>; status: PublisherStatus | null; releases: PublicationReleases | null; reason: string | null }> {
    const list = this.publishers.found.map(({ publisher, plugin }) => {
      const unconfigured = publisherUnconfigured(publisher);
      // An unconfigured destination's origin is a placeholder: never present it as a destination.
      return { name: publisher.name, label: publisher.label, origin: unconfigured ? '' : publisher.origin, routePrefix: publisher.routePrefix, releases: !!publisher.releases && !unconfigured,
        configured: !unconfigured, ...(unconfigured ? { configurationProblem: unconfigured } : {}), ...(plugin ? { settingsModule: plugin.key } : {}) };
    });
    if (m && !publicationTargetOf(m)) return { available: false, publishers: list, status: null, releases: null, reason: 'publication is available only for app projects' };
    if (!m?.publication) return { available: false, publishers: list, status: null, releases: null, reason: 'publication is not configured' };
    const found = publisherFor(this.publishers, m.publication.publisher);
    if (!found) return { available: false, publishers: list, status: null, releases: null, reason: `publisher "${m.publication.publisher}" is unavailable` };
    const unconfigured = publisherUnconfigured(found.publisher);
    if (unconfigured) return { available: false, publishers: list, status: null, releases: null, reason: unconfigured };
    const identity = publicationIdentity(m.publication);
    const status = await this.cachedStatus(found.publisher, identity, cachedOnly);
    return { available: true, publishers: list, status, releases: this.releasesOf(found.publisher, identity, m.publication), reason: null };
  }

  /** Release support of the selected publisher: the last known catalog and the suggested or drafted next version. */
  private releasesOf(publisher: Publisher, identity: PublicationIdentity, publication: PublicationConfig): PublicationReleases | null {
    if (!publisher.releases) return null;
    const entry = this.statuses.get(`${publisher.name}\n${identity.id}\n${identity.slug}`);
    const catalog = entry?.catalog ?? null;
    const suggested = suggestedVersion(catalog?.releases.map((r) => r.version) ?? []);
    const draft = publication.versions?.[publisher.name];
    const top = catalog ? highestVersion(catalog.releases.map((r) => r.version)) : null;
    // A draft at or below the highest retained version was published (or superseded): suggest the next patch instead.
    const nextVersion = draft && !versionProblem(draft) && (!top || compareReleaseVersions(draft, top) > 0) ? draft : suggested;
    return { supported: true, catalog, error: entry?.catalogError ?? null, nextVersion, suggestedVersion: suggested };
  }

  async publicationDestinationsOf(m: Manifest | null, cachedOnly = false): Promise<Record<string, { slug: string; status: PublisherStatus; liveVersion: string | null }>> {
    if (!m?.publication || !publicationTargetOf(m)) return {};
    const publication = m.publication;
    // An unconfigured destination has no real route to check or show.
    return Object.fromEntries(await Promise.all(this.publishers.found.filter(({ publisher }) => !publisherUnconfigured(publisher)).map(async ({ publisher }) => {
      const slug = publication.routes?.[publisher.name] ?? publication.slug;
      const status = await this.cachedStatus(publisher, { id: publication.id, slug }, cachedOnly);
      // The version live there, from the release list read with that status; null when the publisher keeps no versions,
      // the live deployment is a legacy one, or the list has not been read: never a guess.
      const catalog = this.statuses.get(`${publisher.name}
${publication.id}
${slug}`)?.catalog ?? null;
      const liveVersion = catalog?.liveReleaseId ? catalog.releases.find((release) => release.releaseId === catalog.liveReleaseId)?.version ?? null : null;
      return [publisher.name, { slug, status, liveVersion }];
    })));
  }


  /**
   * A publication's status without waiting for its publisher: a status may read remote state (seconds per
   * project), which held the whole project list. Returns the last known status, or `checking` before the first
   * one; a missing or stale entry is read in the background and announced with `publication-status`.
   */
  private async cachedStatus(publisher: Publisher, identity: PublicationIdentity, cachedOnly = false): Promise<PublisherStatus> {
    const selectedUrl = publicationUrl(publisher, identity.slug);
    const key = `${publisher.name}\n${identity.id}\n${identity.slug}`;
    let entry = this.statuses.get(key);
    // A stale project view may show previously collected status, but may not start work in a stale publisher.
    if (cachedOnly) return entry?.status ?? { state: 'checking', selectedUrl };
    if (!entry) this.statuses.set(key, entry = { status: null, catalog: null, catalogError: null, checkedMs: 0, refresh: null, generation: 0 });
    if (!entry.refresh && Date.now() - entry.checkedMs >= this.publicationStatusMaxAgeMs) {
      const current = entry, generation = entry.generation;
      const status = publisher.status(identity).then((status) => {
        const deployedUrl = status.deployedUrl && secureAppAddress(status.deployedUrl) ? status.deployedUrl : undefined;
        return { ...status, selectedUrl, deployedUrl };
      }, (error: Error) => {
        log(`[panel] publisher ${publisher.name} status unavailable: ${error.message}`);
        return { state: 'unavailable' as const, selectedUrl, error: 'publisher status unavailable' };
      });
      // The catalog is read-only remote truth too; a malformed or failing catalog is reported, never invented.
      const catalog: Promise<{ catalog: PublisherReleaseCatalog | null; error: string | null }> = publisher.releases
        ? publisher.releases.catalog(identity).then((value) => ({ catalog: normalizeReleaseCatalog(value), error: null }), (error: Error) => {
          log(`[panel] publisher ${publisher.name} release catalog unavailable: ${error.message}`);
          return { catalog: null, error: `release history unavailable: ${error.message}` };
        })
        : Promise.resolve({ catalog: null, error: null });
      current.refresh = Promise.all([status, catalog]).then(([status, releases]) => {
        if (this.statuses.get(key) !== current) return;
        // A publication job ended while this read ran: what it read may be from before, so the next read starts afresh.
        if (current.generation !== generation) { Object.assign(current, { checkedMs: 0, refresh: null }); return; }
        const changed = JSON.stringify([status, releases]) !== JSON.stringify([current.status, { catalog: current.catalog, error: current.catalogError }]);
        Object.assign(current, { status, catalog: releases.catalog, catalogError: releases.error, checkedMs: Date.now(), refresh: null });
        if (changed) { this.statusChanges++; this.events.emit('publication-status', { publisher: publisher.name, id: identity.id }); }
      });
    }
    if (this.awaitPublicationStatus && entry.refresh) await entry.refresh;
    return entry.status ?? { state: 'checking', selectedUrl };
  }

  /**
   * Reads the project's publication status and release list afresh (Publish asks this before it shows its question), so a
   * decision is made on what is retained now, not on what the page last saw.
   */
  async refreshPublication(p: Project): Promise<void> {
    let target: ReturnType<PublishingService['publicationTarget']>;
    try { target = this.publicationTarget(p); } catch { return; }
    const key = `${target.publisher.name}
${target.identity.id}
${target.identity.slug}`;
    await this.statuses.get(key)?.refresh;
    const entry = this.statuses.get(key);
    if (entry) entry.checkedMs = 0;
    await this.cachedStatus(target.publisher, target.identity);
    await this.statuses.get(key)?.refresh;
  }

  /** A fresh catalog for a release decision: validation never trusts the cache or local intent. */
  private async freshCatalog(publisher: Publisher, identity: PublicationIdentity): Promise<PublisherReleaseCatalog> {
    if (!publisher.releases) throw new HttpError(409, `publisher "${publisher.name}" has no versioned release support`);
    let catalog: PublisherReleaseCatalog;
    try { catalog = normalizeReleaseCatalog(await publisher.releases.catalog(identity)); }
    catch (error) { throw new HttpError(409, `release history unavailable: ${(error as Error).message}`); }
    const entry = this.statuses.get(`${publisher.name}\n${identity.id}\n${identity.slug}`);
    if (entry && !entry.refresh) Object.assign(entry, { catalog, catalogError: null });
    return catalog;
  }

  private publicationTarget(p: Project): { m: Manifest; publication: PublicationConfig; publisher: Publisher; identity: PublicationIdentity; snapshot: PublicationConfig } {
    const m = this.editableManifest(p), publication = m.publication;
    if (!publicationTargetOf(m) || !publication) throw new HttpError(409, 'publication is available only for configured app projects');
    const found = publisherFor(this.publishers, publication.publisher);
    if (!found) throw new HttpError(409, `publisher "${publication.publisher}" is unavailable`);
    const snapshot = { ...publication, routes: publication.routes ? { ...publication.routes } : undefined, versions: publication.versions ? { ...publication.versions } : undefined };
    return { m, publication, publisher: found.publisher, identity: publicationIdentity(publication), snapshot };
  }
  /** The launcher card the publisher records with this deployment: the manifest's presentation plus whether the build ships a 3D icon. */
  private async cardOf(p: Project, m: Manifest): Promise<PublicationCard> {
    const hasModel = await fs.access(path.join(this.entryOf(p, m), 'icon.js')).then(() => true, () => false);
    return publicationCard(m, hasModel);
  }

  /**
   * Publish (no deployment) or update (an owned route exists) the current source. A release-capable publisher needs a
   * stable version above its highest retained one; the decision (version, catalog revision) is captured now and
   * rechecked by the publisher before it mutates anything. Legacy publishers keep their unversioned publish.
   */
  async publish(p: Project, body: { version?: unknown; expectedRevision?: unknown } & RunAdmission = {}): Promise<Job> {
    return this.withPluginServices(async () => {
      // A destination that is not set up is the first thing to say, before the settings the request was made with are checked.
      const unconfigured = publisherUnconfigured(this.publicationTarget(p).publisher);
      if (unconfigured) throw new HttpError(409, unconfigured, { configuration: true });
      const admission = await this.admitDelivery(p, 'publish', body);
      return this.preparePublish(await this.prepareProject(p), body, admission);
    });
  }
  async preparePublish(p: Project, body: { version?: unknown; expectedRevision?: unknown }, admission: DeliveryAdmission): Promise<Job> {
    const { m: own, publisher, identity, snapshot } = this.publicationTarget(p);
    // A destination that is not set up is refused whatever settings come with the request.
    const unconfigured = publisherUnconfigured(publisher);
    if (unconfigured) throw new HttpError(409, unconfigured, { configuration: true });
    const { settings, controllers } = admission;
    // Publish follows the Run platform, on a copy: the app's Build platform, route and saved choices stay as they are.
    const published = projectRunOperation(own, settings), headset = settings.platform === 'headset';
    const packager = headset ? packagerFor(this.packagers, published.platform ?? '')?.packager : undefined;
    if (headset && (!packager || targetOf(packager) !== 'webxr')) throw new HttpError(409, 'Headset (not available): its platform plugin cannot use a published app', { reason: 'platform-unavailable' });
    const m = headset ? published : own;
    const errors = publisher.validate(identity);
    if (errors.length) throw new HttpError(400, errors.map((e) => e.message).join('; '), { errors });
    const selection = await this.deliverySelection(published, settings);
    const build = async (ctx: JobContext) => {
      await this.port.delivery.recheck(settings);
      for (const line of this.port.delivery.lines(admission)) ctx.line(line);
      await this.ensureBrowserBuild(p, m, ctx, true);
    };
    if (!publisher.releases) {
      if (body.version !== undefined) throw new HttpError(409, `publisher "${publisher.name}" has no versioned release support`);
      return this.startJob('publication', p.id, `Build and publish (${publisher.name}): ${m.name}`, async (ctx) => {
        await build(ctx);
        return this.withPublicationInputs(ctx, p, published, selection, controllers, undefined, async app => publisher.publish({ app, publication: identity, card: await this.cardOf(p, m), log: ctx.line }));
      }, 'publish', snapshot);
    }
    const version = body.version;
    const problem = versionProblem(version);
    if (problem) throw new HttpError(400, `publication ${problem}`, { errors: [{ field: 'publication.version', message: problem }] });
    if (body.expectedRevision !== undefined && body.expectedRevision !== null && typeof body.expectedRevision !== 'string') throw new HttpError(400, 'expectedRevision must be a string');
    const catalog = await this.freshCatalog(publisher, identity);
    if (body.expectedRevision !== undefined && body.expectedRevision !== catalog.revision) throw new HttpError(409, 'The release list changed since it was shown. Check the live and next version, then try again', { stale: 'release-catalog', revision: catalog.revision });
    const top = highestVersion(catalog.releases.map((r) => r.version));
    if (top && compareReleaseVersions(version as string, top) <= 0) throw new HttpError(409, `Version ${version} is not above ${top}, the highest published version`, { errors: [{ field: 'publication.version', message: `Choose a version above ${top}, the highest published one.` }], revision: catalog.revision });
    const deployed = catalog.liveReleaseId !== null || catalog.legacyLive || catalog.requestedReleaseId !== null;
    const operation = deployed ? 'update' : 'publish';
    const releases = publisher.releases;
    const release = { version: version as string, expectedRevision: catalog.revision };
    return this.startJob('publication', p.id, `Build and ${operation} ${version} (${publisher.name}): ${m.name}`, async (ctx) => {
      await build(ctx);
      return this.withPublicationInputs(ctx, p, published, selection, controllers, release.version, async app => this.retained(ctx, await releases.publish({ app, publication: identity, version: release.version, expectedRevision: release.expectedRevision, card: await this.cardOf(p, m), log: ctx.line })));
    }, operation, snapshot, release);
  }

  /** Make a retained release live: exact retained bytes at the canonical route, no rebuild, after confirmation. */
  async activate(p: Project, body: { releaseId?: unknown; expectedRevision?: unknown; confirm?: unknown }): Promise<Job> {
    return this.withPluginServices(async () => this.prepareActivate(await this.prepareProject(p), body));
  }
  async prepareActivate(p: Project, body: { releaseId?: unknown; expectedRevision?: unknown; confirm?: unknown }): Promise<Job> {
    const { m, publisher, identity, snapshot } = this.publicationTarget(p);
    if (!publisher.releases) throw new HttpError(409, `publisher "${publisher.name}" has no versioned release support`);
    const idProblem = releaseIdProblem(body.releaseId);
    if (idProblem) throw new HttpError(400, idProblem);
    if (body.expectedRevision !== undefined && body.expectedRevision !== null && typeof body.expectedRevision !== 'string') throw new HttpError(400, 'expectedRevision must be a string');
    const errors = publisher.validate(identity);
    if (errors.length) throw new HttpError(400, errors.map((e) => e.message).join('; '), { errors });
    const catalog = await this.freshCatalog(publisher, identity);
    const releaseId = body.releaseId as string;
    const target = catalog.releases.find((r) => r.releaseId === releaseId);
    if (!target) throw new HttpError(409, 'that release is not retained for this publication', { revision: catalog.revision });
    if (body.expectedRevision !== undefined && body.expectedRevision !== catalog.revision) throw new HttpError(409, 'The release list changed since it was shown. Check the live and next version, then try again', { stale: 'release-catalog', revision: catalog.revision });
    if (catalog.liveReleaseId === releaseId) throw new HttpError(409, `${target.version ? `Version ${target.version}` : 'The legacy release'} is already live`, { alreadyLive: true, revision: catalog.revision });
    if (body.confirm !== true) throw new HttpError(409, 'making a release live requires confirmation', { needsConfirm: 'activate', revision: catalog.revision });
    const releases = publisher.releases;
    const release = { releaseId, expectedRevision: catalog.revision };
    return this.startJob('publication', p.id, `Make ${target.version ?? 'legacy release'} live (${publisher.name}): ${m.name}`, async (ctx) => {
      await this.checkEffectiveManifest(p);
      ctx.line(`Activating retained release ${target.version ?? 'legacy'} without rebuilding current source.`);
      return this.retained(ctx, await releases.activate({ publication: identity, releaseId: release.releaseId, expectedRevision: release.expectedRevision, card: await this.cardOf(p, m), log: ctx.line }));
    }, 'activate', snapshot, release);
  }

  /** Remove a retained release that is not live or requested, after confirmation: history shrinks, the live route is untouched. */
  async deleteRelease(p: Project, body: { releaseId?: unknown; expectedRevision?: unknown; confirm?: unknown }): Promise<Job> {
    return this.withPluginServices(async () => this.prepareDeleteRelease(await this.prepareProject(p), body));
  }
  async prepareDeleteRelease(p: Project, body: { releaseId?: unknown; expectedRevision?: unknown; confirm?: unknown }): Promise<Job> {
    const { m, publisher, identity, snapshot } = this.publicationTarget(p);
    if (!publisher.releases) throw new HttpError(409, `publisher "${publisher.name}" has no versioned release support`);
    const idProblem = releaseIdProblem(body.releaseId);
    if (idProblem) throw new HttpError(400, idProblem);
    if (body.expectedRevision !== undefined && body.expectedRevision !== null && typeof body.expectedRevision !== 'string') throw new HttpError(400, 'expectedRevision must be a string');
    const errors = publisher.validate(identity);
    if (errors.length) throw new HttpError(400, errors.map((e) => e.message).join('; '), { errors });
    const catalog = await this.freshCatalog(publisher, identity);
    const releaseId = body.releaseId as string;
    const target = catalog.releases.find((r) => r.releaseId === releaseId);
    if (!target) throw new HttpError(409, 'that release is not retained for this publication', { revision: catalog.revision });
    if (body.expectedRevision !== undefined && body.expectedRevision !== catalog.revision) throw new HttpError(409, 'The release list changed since it was shown. Check the live and next version, then try again', { stale: 'release-catalog', revision: catalog.revision });
    const label = target.version ?? 'the legacy release';
    if (catalog.liveReleaseId === releaseId) throw new HttpError(409, `${label} is live; activate another version or unpublish before deleting it`, { live: true, revision: catalog.revision });
    if (catalog.requestedReleaseId === releaseId) throw new HttpError(409, `${label} is the requested deployment; activate another version or unpublish before deleting it`, { requested: true, revision: catalog.revision });
    if (body.confirm !== true) throw new HttpError(409, 'deleting a release requires confirmation', { needsConfirm: 'delete-release', revision: catalog.revision });
    const releases = publisher.releases;
    const release = { releaseId, expectedRevision: catalog.revision };
    return this.startJob('publication', p.id, `Delete ${label} (${publisher.name}): ${m.name}`, async (ctx) => {
      await this.checkEffectiveManifest(p);
      ctx.line(`Deleting retained release ${label}; the live route is not changed.`);
      return releases.delete({ publication: identity, releaseId: release.releaseId, expectedRevision: release.expectedRevision, log: ctx.line });
    }, 'delete-release', snapshot, release);
  }

  async unpublish(p: Project, body: { confirm?: boolean; publisher?: unknown }): Promise<Job> {
    return this.withPluginServices(async () => this.prepareUnpublish(await this.prepareProject(p), body));
  }
  async prepareUnpublish(p: Project, body: { confirm?: boolean; publisher?: unknown }): Promise<Job> {
    if (!body.confirm) throw new HttpError(409, 'unpublish requires confirmation', { needsConfirm: 'unpublish' });
    if (body.publisher !== undefined && typeof body.publisher !== 'string') throw new HttpError(400, 'publisher must be a publisher name');
    const target = this.publicationTarget(p);
    const { m } = target;
    let { publisher, identity, snapshot } = target;
    // The Publish tab's Live list unpublishes from any publisher where the app is live, not only the selected one:
    // that publisher, at its own route for this app, as the Live list shows it.
    if (typeof body.publisher === 'string' && body.publisher !== target.publication.publisher) {
      const found = publisherFor(this.publishers, body.publisher);
      if (!found || publisherUnconfigured(found.publisher)) throw new HttpError(409, `publisher "${body.publisher}" is unavailable`);
      const slug = target.publication.routes?.[found.publisher.name] ?? target.publication.slug;
      publisher = found.publisher;
      identity = { id: target.publication.id, slug };
      snapshot = { ...snapshot, publisher: found.publisher.name, slug };
    }
    return this.startJob('publication', p.id, `Unpublish (${publisher.name}): ${m.name}`, async (ctx) => {
      await this.checkEffectiveManifest(p);
      return this.retained(ctx, await publisher.unpublish({ publication: identity, log: ctx.line }));
    }, 'unpublish', snapshot);
  }

  /**
   * Discovers publishers again after an account or prerequisite job, so the Publish tab and Settings follow a sign-in
   * without a restart. Only publishers are read again: their code and declarations did not change, and a full
   * service refresh would wait for every other job. A refresh already under way reads them anyway.
   */
  async rediscoverPublishers(): Promise<void> {
    if (this.port.pluginsBusy()) return;
    try { this.port.registry.replacePublishers(await discoverPublishers(this.workspace, this.repo)); }
    catch (error) { log(`[panel] publishers not refreshed: ${(error as Error).message}`); return; }
    this.statuses.clear();
    this.events.emit('plugins-changed', {}); this.events.emit('projects-changed', {});
  }

  /** The publisher of plugin `pluginKey` named `name`, for its Settings actions. */
  private pluginPublisher(pluginKey: string, name: string) {
    const found = this.publishers.found.find(item => item.plugin?.key === pluginKey && item.publisher.name === name);
    if (!found) throw new HttpError(404, `plugin has no available publisher ${name}`);
    return found;
  }

  /** Sign in or Sign out as a job with the shared progress dialog; the panel never sees a credential. */
  async publisherAccountAction(pluginKey: string, name: string, action: 'sign-in' | 'sign-out'): Promise<Job> {
    return this.withPluginServices(async () => {
      const found = this.pluginPublisher(pluginKey, name), account = found.publisher.account;
      if (!account) throw new HttpError(409, `publisher ${name} has no account`);
      // Signing in needs the prerequisite; signing out is always possible, also while a later setup step is pending.
      if (action === 'sign-in' && found.setup && found.setup.state !== 'ready') throw new HttpError(409, found.setup.reason ?? 'Install the prerequisite first');
      if (action === 'sign-in' && found.account?.state === 'unavailable') throw new HttpError(409, found.account.problem ?? 'Sign-in is unavailable');
      const label = found.publisher.label ?? name;
      return this.startJob('publisher-account', null, `${action === 'sign-in' ? 'Sign in to' : 'Sign out of'} ${label}`, async ctx => {
        if (action === 'sign-in') {
          try { await account.signIn({ log: ctx.line, signal: ctx.signal ?? new AbortController().signal }); }
          catch (error) { throwIfJobCancelled(ctx); throw error; }
          throwIfJobCancelled(ctx);
          const after = await account.status();
          if (after?.state !== 'signedIn') throw new Error('The sign-in did not finish. Try again.');
          ctx.line(`Signed in to ${label}.`);
        } else {
          await account.signOut({ log: ctx.line });
          ctx.line(`Signed out of ${label}.`);
        }
        return { publisher: name, action };
      }, null, null, null, { key: `publisher-account\0${name}` });
    });
  }

  /** Install: the publisher's own setup as a job, successful only when its status then reports ready. */
  async publisherSetup(pluginKey: string, name: string): Promise<Job> {
    return this.withPluginServices(async () => {
      const found = this.pluginPublisher(pluginKey, name), publisher = found.publisher;
      if (!publisher.setup || !publisher.setupStatus) throw new HttpError(409, `publisher ${name} has no prerequisite to install`);
      const status = await readSetupStatus(publisher);
      if (status?.state !== 'setup-required') throw new HttpError(409, status?.state === 'ready' ? 'The prerequisite is already installed' : status?.reason ?? 'The prerequisite cannot be installed');
      const label = publisher.label ?? name;
      return this.startJob('publisher-setup', null, `Install the prerequisite of ${label}`, async ctx => {
        try { await publisher.setup!({ log: ctx.line, signal: ctx.signal ?? new AbortController().signal }); }
        catch (error) { throwIfJobCancelled(ctx); throw error; }
        throwIfJobCancelled(ctx);
        // Confirmed by asking again, never by the installer's exit code.
        const after = await readSetupStatus(publisher);
        if (after?.state !== 'ready') throw new Error(after?.reason ?? `The prerequisite of ${label} is not ready after installing`);
        ctx.line(`The prerequisite of ${label} is ready.`);
        return { publisher: name };
      }, null, null, null, { key: `publisher-setup\0${name}` });
    });
  }
}
