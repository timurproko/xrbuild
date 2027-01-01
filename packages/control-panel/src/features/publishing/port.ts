import { deliveryLines } from '../../delivery-lines.ts';
import type { JobContext, JobRunner } from '../../jobs.ts';
import type { Manifest, Project } from '../../projects.ts';
import type { PackagerDiscovery } from '../../packagers.ts';
import type { PublisherDiscovery } from '../../publishers.ts';
import type { AdmittedRunSettings } from '../../run-operation-snapshot.ts';
import type { RunAdmission } from '../run/contracts.ts';
import type { DeliveryAdmission, PublicationSelection, PublishingPort } from './contracts.ts';

/** The panel members the publishing port reads. */
export interface PublishingHost {
  readonly instanceId: string;
  readonly repo: string;
  readonly workspace: string;
  readonly events: PublishingPort['events'];
  awaitPublicationStatus: boolean;
  publicationStatusMaxAgeMs: number;
  publishers: PublisherDiscovery;
  readonly packagers: PackagerDiscovery;
  readonly changingPlugins: boolean;
  readonly servicesPending: boolean;
  readonly servicesSync: unknown;
  readonly runSettings: { recheck(settings: AdmittedRunSettings): Promise<void> };
  readonly rebuild: { browserBuild: { checkEffectiveManifest(p: Project): Promise<void> } };
  withPluginServices<T>(work: () => Promise<T>): Promise<T>;
  startJob(...args: Parameters<JobRunner['start']>): ReturnType<JobRunner['start']>;
  prepareProject(p: Project): Promise<Project>;
  editableManifest(p: Project): Manifest;
  entryOf(p: Project, m: Manifest): string;
  admitDelivery(p: Project, operation: 'publish', input: RunAdmission): Promise<DeliveryAdmission>;
  deliverySelection(m: Manifest, settings: AdmittedRunSettings): PublicationSelection;
  withPublicationInputs: PublishingPort['delivery']['withInputs'];
  ensureBrowserBuild(p: Project, m: Manifest, ctx: JobContext, requireScriptOnStale?: boolean): Promise<void>;
  retained: PublishingPort['retained'];
}

/** What the publishing feature takes from the panel: its registry, jobs, events, projects and delivery steps. */
export function publishingPort(host: PublishingHost): PublishingPort {
  return {
    get instanceId() { return host.instanceId; },
    get repo() { return host.repo; },
    get workspace() { return host.workspace; },
    get events() { return host.events; },
    get seams() { return { get awaitPublicationStatus() { return host.awaitPublicationStatus; }, get publicationStatusMaxAgeMs() { return host.publicationStatusMaxAgeMs; } }; },
    registry: { publishers: () => host.publishers, replacePublishers: value => { host.publishers = value; }, packagers: () => host.packagers },
    pluginsBusy: () => host.changingPlugins || host.servicesPending || host.servicesSync !== null,
    pluginServices: work => host.withPluginServices(work),
    jobs: { start: (...args) => host.startJob(...args) },
    projects: {
      prepare: p => host.prepareProject(p),
      editable: p => host.editableManifest(p),
      checkEffective: p => host.rebuild.browserBuild.checkEffectiveManifest(p),
      entryOf: (p, m) => host.entryOf(p, m),
    },
    delivery: {
      admit: (p, operation, input) => host.admitDelivery(p, operation, input),
      selection: async (m, settings) => host.deliverySelection(m, settings),
      withInputs: (ctx, p, m, selection, controllers, version, use) => host.withPublicationInputs(ctx, p, m, selection, controllers, version, use),
      ensureBrowserBuild: (p, m, ctx, requireScriptOnStale) => host.ensureBrowserBuild(p, m, ctx, requireScriptOnStale),
      recheck: settings => host.runSettings.recheck(settings),
      lines: admission => deliveryLines(admission),
    },
    retained: (ctx, result) => host.retained(ctx, result),
  };
}
