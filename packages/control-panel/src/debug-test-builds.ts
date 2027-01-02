import fs from 'node:fs';
import path from 'node:path';
import { ascendisBuild, BENCH_COMMAND_LABELS, benchCommands, benchCommandsFor, findBenchExe, hasBench, readBenchUsage, smoothingAvailable, trackerBuilds, type PrerequisiteGroup } from '@xr-build/pc-checks/engine';
import { missingVoiceFiles, voiceFiles } from './voice-model-store.ts';
import { liveCorrectionRegistry } from './hand-correction-state.ts';
import { resolvedHostFreshness } from './host-build.ts';
import type { TestPrerequisite } from '../ui/shared/models/debug-tests.ts';

/** The host and plugin builds as the panel's GET /api/host reads them (host-build.ts). */
export type HostBuilds = { exists: boolean; plugins?: { dir: string; built: boolean; outdated: boolean }[] };
/** Where a test's builds are read: the panel's workspace and host builds, `pnpm bench:hands` and the skeleton layers. */
export type BuildPorts = {
  workspace: string;
  host(): Promise<HostBuilds>;
  /** What `pnpm bench:hands` prints with no command, with its exit code. */
  benchUsage(): Promise<{ code: number; lines: string[] }>;
  /** Whether the skeleton layers offer Smoothing. */
  smoothing(): Promise<boolean>;
  /** How many of Voice Assistant's model files are missing or damaged on this PC. */
  voiceModelsMissing?(): Promise<number>;
};

/** The panel's own reads: the same ones GET /api/host, the checks' bench:hands runs and GET /api/hands/correction make. */
export const panelBuildPorts = (core: string, workspace: string): BuildPorts => ({
  workspace,
  host: () => resolvedHostFreshness(core, workspace),
  benchUsage: () => readBenchUsage(workspace),
  smoothing: async () => smoothingAvailable((await liveCorrectionRegistry(core, workspace)).plugins),
  voiceModelsMissing: async () => (await missingVoiceFiles(core, workspace, await voiceFiles(core))).length,
});

// Running bench:hands takes seconds, so its answer is kept this long while the workspace's package.json stays the same.
const USAGE_MS = 60_000;
const list = (names: string[]) => names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : names[0];

/**
 * The Prerequisites rows of what a test needs built, or brought by Update: each missing one names the panel job that makes
 * it ready, Rebuild or Update, which its row runs as the panel menu does.
 */
export class BuildNeeds {
  private readonly ports: BuildPorts;
  private usage: { key: string; at: number; read: Promise<{ code: number; lines: string[] }> } | null = null;
  constructor(ports: BuildPorts) { this.ports = ports; }

  /** `fresh` runs bench:hands again rather than use its answer from the last minute. */
  /** The rows `rows` lists for these needs, by name only, before they are read. */
  names(needs: PrerequisiteGroup[]): { id: string; label: string }[] {
    const all: [PrerequisiteGroup, string, string][] = [['host', 'host', 'XR Build host'], ['hand-tracker', 'hand-tracker', 'Hand tracker'], ['camera-recorder', 'camera-recorder', 'Camera recorder'],
      ['bench-hands', 'bench-hands', 'bench:hands'], ['ascendis', 'ascendis', 'Ascendis'], ['smoothing', 'smoothing', 'Smoothing'], ['voice-models', 'voice-models', 'Voice model files']];
    return all.filter(([need]) => needs.includes(need)).map(([, id, label]) => ({ id, label }));
  }

  async rows(needs: PrerequisiteGroup[], check: string, part: string, fresh: boolean): Promise<TestPrerequisite[]> {
    const { workspace } = this.ports, items: TestPrerequisite[] = [];
    const ready = (id: string, label: string): TestPrerequisite => ({ id, label, state: 'ready' });
    const missing = (id: string, label: string, detail: string, fix: 'rebuild' | 'update'): TestPrerequisite => ({ id, label, state: 'missing', detail, fix });
    const blocked = (id: string, label: string, detail: string): TestPrerequisite => ({ id, label, state: 'blocked', detail });
    const host = needs.some(need => ['host', 'hand-tracker', 'camera-recorder'].includes(need)) ? await this.ports.host().catch(() => null) : null;
    const trackers = host ? trackerBuilds(host) : [], stale = trackers.find(build => !build.built || build.outdated);
    if (needs.includes('host')) items.push(!host ? blocked('host', 'XR Build host', 'Could not be checked') : host.exists ? ready('host', 'XR Build host') : missing('host', 'XR Build host', 'Not built', 'rebuild'));
    // A panel that lists no hand tracker build has none to rebuild, and the checks then run without one.
    if (needs.includes('hand-tracker') && (!host || trackers.length)) items.push(!host ? blocked('hand-tracker', 'Hand tracker', 'Could not be checked')
      : stale ? missing('hand-tracker', 'Hand tracker', stale.built ? 'Older than its source' : 'Not built', 'rebuild') : ready('hand-tracker', 'Hand tracker'));
    // Rebuild puts the recorder beside a tracker built from current source; a current tracker without it needs Update's source.
    if (needs.includes('camera-recorder')) items.push(findBenchExe(workspace) ? ready('camera-recorder', 'Camera recorder') : missing('camera-recorder', 'Camera recorder', 'Missing', stale ? 'rebuild' : 'update'));
    if (needs.includes('bench-hands')) items.push(await this.bench(check, part, fresh));
    if (needs.includes('ascendis')) {
      const build = ascendisBuild(workspace);
      items.push(fs.existsSync(path.join(build, 'index.html')) ? ready('ascendis', 'Ascendis')
        : fs.existsSync(path.dirname(build)) ? missing('ascendis', 'Ascendis', 'Not built', 'rebuild') : blocked('ascendis', 'Ascendis', 'Not in this workspace'));
    }
    if (needs.includes('smoothing')) {
      const available = await this.ports.smoothing().catch(() => null);
      items.push(available === null ? blocked('smoothing', 'Smoothing', 'Could not be checked') : available ? ready('smoothing', 'Smoothing') : missing('smoothing', 'Smoothing', 'Not available', 'update'));
    }
    // The files are licensed and large: the App card's Models row downloads them after the license is accepted there, never this row.
    if (needs.includes('voice-models')) {
      const missingFiles = await this.ports.voiceModelsMissing?.().catch(() => null) ?? null;
      items.push(missingFiles === null ? blocked('voice-models', 'Voice model files', 'Could not be checked')
        : missingFiles === 0 ? ready('voice-models', 'Voice model files') : blocked('voice-models', 'Voice model files', `${missingFiles} missing. Download them in App > Models`));
    }
    return items;
  }

  /** The workspace's bench:hands with the commands the part uses; Update brings a workspace's newer commands. */
  private async bench(check: string, part: string, fresh: boolean): Promise<TestPrerequisite> {
    const id = 'bench-hands', label = 'bench:hands', { workspace } = this.ports;
    if (!hasBench(workspace)) return { id, label, state: 'missing', detail: 'Not in this workspace', fix: 'update' };
    const { all, any } = benchCommandsFor(check, part);
    if (!all.length && !any.length) return { id, label, state: 'ready' };
    const usage = await this.readUsage(fresh);
    if (usage.code !== 0) return { id, label, state: 'blocked', detail: `Did not run (code ${usage.code})` };
    const has = benchCommands(usage.lines), lacking = all.find(name => !has[name]);
    if (lacking) return { id, label, state: 'missing', detail: lacking === 'latencyVariants' ? 'No sweep --latency-variants' : `No ${BENCH_COMMAND_LABELS[lacking]}`, fix: 'update' };
    if (any.length && !any.some(name => has[name])) return { id, label, state: 'missing', detail: `No ${list(any.map(name => BENCH_COMMAND_LABELS[name]))}`, fix: 'update' };
    return { id, label, state: 'ready' };
  }

  private readUsage(fresh: boolean) {
    const stat = fs.statSync(path.join(this.ports.workspace, 'package.json'), { throwIfNoEntry: false });
    const key = `${stat?.mtimeMs}:${stat?.size}`, kept = this.usage;
    if (!fresh && kept?.key === key && Date.now() - kept.at < USAGE_MS) return kept.read;
    const read = this.ports.benchUsage().catch(() => ({ code: -1, lines: [] }));
    this.usage = { key, at: Date.now(), read };
    return read;
  }
}
