import type { Job, JobContext, JobRunner } from '../../jobs.ts';
import type { Manifest, Project } from '../../projects.ts';
import type { PackagerDiscovery } from '../../packagers.ts';
import type { PublisherDiscovery, PublisherReleaseCatalog, PublisherStatus } from '../../publishers.ts';
import type { AdmittedRunSettings } from '../../run-operation-snapshot.ts';
import type { ResolvedControllerMapping } from '../../controller-mappings-state.ts';
import type { EventBus } from '../../platform/events.ts';
import type { RunAdmission } from '../packaging/contracts.ts';
import type { HandProfile } from '@app/runtime/core';
import type { XrInputs } from '../../hand-policy-document.ts';

/** What Publish, Build and Export make, taken once when the action is started: its Run settings and the app's controller bindings. */
export interface DeliveryAdmission { settings: AdmittedRunSettings; controllers: ResolvedControllerMapping | null }
export interface PublicationSelection { handPolicy: 'off' | 'native' | 'webxr'; handProfile?: HandProfile; headsetInputs?: XrInputs }

/** Release support of the selected publisher as the UI sees it (`publication.releases`). */
export interface PublicationReleases {
  supported: true;
  /** last known catalog from the publisher; null before the first read or while unavailable */
  catalog: PublisherReleaseCatalog | null;
  error: string | null;
  /** the draft to show: the saved draft while it still exceeds retained history, else the suggestion */
  nextVersion: string;
  suggestedVersion: string;
}

/** A publication's last status and release catalog, with the read that refreshes it. */
export interface PublicationStatusEntry {
  status: PublisherStatus | null;
  catalog: PublisherReleaseCatalog | null;
  catalogError: string | null;
  checkedMs: number;
  refresh: Promise<void> | null;
  /** counts publication jobs that ended: a status read begun before one ended is never kept as fresh */
  generation: number;
}

/** What the publishing feature takes from the panel: its registry, jobs, events, projects and delivery steps. */
export interface PublishingPort {
  readonly instanceId: string;
  readonly repo: string;
  readonly workspace: string;
  readonly events: Pick<EventBus, 'emit'>;
  /** tests set these on the panel; the port reads them live */
  readonly seams: { readonly awaitPublicationStatus: boolean; readonly publicationStatusMaxAgeMs: number };
  registry: { publishers(): PublisherDiscovery; replacePublishers(value: PublisherDiscovery): void; packagers(): PackagerDiscovery };
  /** true while plugin code or services are changing, so publisher discovery waits for the change */
  pluginsBusy(): boolean;
  pluginServices<T>(work: () => Promise<T>): Promise<T>;
  jobs: { start(...args: Parameters<JobRunner['start']>): Job };
  projects: {
    prepare(p: Project): Promise<Project>;
    editable(p: Project): Manifest;
    checkEffective(p: Project): Promise<void>;
    entryOf(p: Project, m: Manifest): string;
  };
  delivery: {
    admit(p: Project, operation: 'publish', input: RunAdmission): Promise<DeliveryAdmission>;
    selection(m: Manifest, settings: AdmittedRunSettings): Promise<PublicationSelection>;
    withInputs<T>(ctx: JobContext, p: Project, m: Manifest, selection: PublicationSelection, controllers: ResolvedControllerMapping | null | undefined, version: string | undefined, use: (app: string) => Promise<T>): Promise<T>;
    ensureBrowserBuild(p: Project, m: Manifest, ctx: JobContext, requireScriptOnStale?: boolean): Promise<void>;
    recheck(settings: AdmittedRunSettings): Promise<void>;
    lines(admission: DeliveryAdmission): string[];
  };
  retained<T>(ctx: JobContext, result: T): Promise<T>;
}

/** The commands the publish routes call; the service implements them. */
export interface PublishingRoutePort {
  publish(p: Project, body: { version?: unknown; expectedRevision?: unknown } & RunAdmission): Promise<Job>;
  activate(p: Project, body: { releaseId?: unknown; expectedRevision?: unknown; confirm?: unknown }): Promise<Job>;
  deleteRelease(p: Project, body: { releaseId?: unknown; expectedRevision?: unknown; confirm?: unknown }): Promise<Job>;
  unpublish(p: Project, body: { confirm?: boolean; publisher?: unknown }): Promise<Job>;
  refreshPublication(p: Project): Promise<void>;
}
