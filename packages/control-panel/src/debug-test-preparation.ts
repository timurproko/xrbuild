import fs from 'node:fs';
import path from 'node:path';
import { PREPARATION, preparationFor, wifiOnly } from '@xr-build/pc-checks/engine';
import { diagnosticText } from './debug-test-diagnostics.ts';
import type { Job } from './jobs.ts';
import { environmentPair, type EnvironmentPackage } from './environment-preparation.ts';
import type { TestPrerequisite } from '../ui/shared/models/debug-tests.ts';

type StartedJob = Omit<Job, 'lines'>;
type Log = (line: string) => void;
export type PreparedCopy = { id: string; dir: string; folder: string; label: string };
export type PreparedPackage = { apk: string; sha256: string; version: string };
export type PreparedExe = { file: string; id: string; size: number; mtime: number };
/**
 * What a check is handed at Play, each item ready under Prerequisites for this very selection; `recording`, the newest
 * kept Camera recording's folder, comes from the test results rather than from a preparation.
 */
export type Prepared = { copy?: PreparedCopy; package?: PreparedPackage; exe?: unknown; recording?: string; environmentPackages?: { color: EnvironmentPackage; hdr: EnvironmentPackage } };
/** A row's name. A step that runs over Wi-Fi alone ends on the Wi-Fi row, so it says how that Quest is connected. */
const labelOf = (id: string, selection: PreparationSelection) => id === 'quest-wifi' && wifiOnly(selection.check, selection.part) ? 'Quest connected over Wi-Fi' : PREPARATION[id as keyof typeof PREPARATION] ?? id;

export type PreparationPorts = {
  /** Where the record of what was prepared, and the built test package, are kept. */
  folder: string;
  /** An app's build inputs (sources, manifest, packages) as one digest; null while the app is not in the workspace. */
  digest(projectId: string): Promise<string | null>;
  /** What the test package is built from, as one digest: UI Kit's sources and saved Headset settings and XR Build's version. */
  packageInputs(): Promise<string>;
  copy(app: string, log: Log): Promise<PreparedCopy>;
  build(log: Log): Promise<PreparedPackage>;
  buildEnvironment?(app: string, source: string, pair: string, variant: 'color' | 'hdr', log: Log, signal: AbortSignal): Promise<EnvironmentPackage>;
  sha256(file: string): Promise<string | null>;
  /** The one Quest on the cable, or why there is none. */
  quest(): Promise<{ serial: string } | { problem: string }>;
  installed(serial: string): Promise<string | null>;
  install(serial: string, built: PreparedPackage, log: Log): Promise<void>;
  /** Whether a Quest answers over Wi-Fi now, and otherwise why not and whether one on the cable can set it up. */
  wifi(): Promise<{ ready: boolean; cable: boolean; reason?: string }>;
  setUpWifi(log: Log): Promise<void>;
  /** Reads the installed package the executable belongs to, as the Installed package check uses it. */
  identify(file: string): Promise<unknown>;
  job(title: string, work: (log: Log, signal?: AbortSignal) => Promise<void>): StartedJob | Promise<StartedJob>;
};
type Kept = { copies: { [app: string]: PreparedCopy & { source: string; copy: string } }; package?: PreparedPackage & { inputs: string }; environments?: Record<string, { source: string; inputs: string; pair: string; color?: EnvironmentPackage; hdr?: EnvironmentPackage }> };
export type PreparationSelection = { check: string; platform: string; part: string; app: string; exe?: PreparedExe | null };
export type Verb = NonNullable<TestPrerequisite['verb']>;
const TITLES: { [id: string]: string } = { 'app-copy': 'Prepare the test copy', 'test-package': 'Build the test app package', 'test-install': 'Install the test app on the Quest', exe: 'Verify the Windows executable', 'quest-wifi': 'Set up Wi-Fi to the Quest', 'environment-color-package': 'Build the Color package', 'environment-hdr-package': 'Build the HDR package' };
/** The Quest rows: each reads or changes the Quest, so each follows the rows that need no headset. */
export const QUEST_ROWS: readonly string[] = ['test-install', 'quest-wifi'];

/**
 * What a Debug Test prepares before Play, each as a Prerequisites row that preparationFor (tools/pc-checks/parts.mjs)
 * declares: the app's test copy, the test app package and its install on the Quest, the chosen Windows executable and Wi-Fi
 * to the Quest. A row reads ready only for the app, sources, settings and Quest the test will use; a ready copy or package
 * is reused by the next test. The record lives in the workspace's state folder, beside the kept package.
 */
export class TestPreparation {
  private readonly ports: PreparationPorts;
  private readonly digests = new Map<string, { at: number; digest: Promise<string | null> }>();
  private identified: { exe: PreparedExe; found: unknown } | null = null;
  constructor(ports: PreparationPorts) { this.ports = ports; }

  private get file() { return path.join(this.ports.folder, 'prepared.json'); }
  private read(): Kept {
    try { const record = JSON.parse(fs.readFileSync(this.file, 'utf8')); return record && typeof record === 'object' ? { copies: {}, ...record } : { copies: {} }; }
    catch { return { copies: {} }; }
  }
  private write(change: (record: Kept) => void) {
    const record = this.read(); change(record);
    fs.mkdirSync(this.ports.folder, { recursive: true });
    fs.writeFileSync(this.file + '.tmp', JSON.stringify(record, null, 2)); fs.renameSync(this.file + '.tmp', this.file);
  }
  /** A digest read in the last few seconds is reused, so a page reading its rows every few seconds scans an app only then. */
  private digest(id: string, fresh: boolean) {
    const known = this.digests.get(id);
    if (!fresh && known && Date.now() - known.at < 10000) return known.digest;
    const digest = this.ports.digest(id).catch(() => null);
    this.digests.set(id, { at: Date.now(), digest });
    return digest;
  }

  /** The rows the selection's preparation lists, in preparationFor's order. `running` leaves out what a running test changes. */
  /** The rows `rows` lists, by name only, before they are read. */
  names(selection: PreparationSelection): { id: string; label: string }[] {
    return preparationFor(selection.check, selection.platform, selection.part).map(id => ({ id, label: labelOf(id, selection) }));
  }

  async rows(selection: PreparationSelection, fresh = false, running = false): Promise<TestPrerequisite[]> {
    const ids = preparationFor(selection.check, selection.platform, selection.part);
    return Promise.all(ids.map(id => this.row(id, selection, fresh, running)));
  }

  private async row(id: string, selection: PreparationSelection, fresh: boolean, running: boolean): Promise<TestPrerequisite> {
    const label = labelOf(id, selection), record = this.read();
    const missing = (verb: Verb, detail: string): TestPrerequisite => ({ id, label, state: 'missing', installable: true, verb, detail });
    if (id === 'app-copy') {
      if (!selection.app) return { id, label, state: 'blocked', detail: 'Choose an app under Run first' };
      const kept = record.copies[selection.app], source = await this.digest(selection.app, fresh);
      if (!kept) return missing('prepare', 'Not prepared');
      if (!source || source !== kept.source) return missing('prepare', 'The app changed since');
      if (!running && await this.digest(kept.id, fresh) !== kept.copy) return missing('prepare', 'Changed since it was prepared');
      return { id, label, state: 'ready' };
    }
    if (id === 'environment-color-package' || id === 'environment-hdr-package') {
      if (!selection.app) return { id, label, state: 'blocked', detail: 'Choose an app under Run first' };
      const current = await this.digest(selection.app, fresh), pair = record.environments?.[selection.app];
      const variant = id === 'environment-color-package' ? 'color' : 'hdr', kept = pair?.[variant];
      if (!pair || !kept) return missing('build', 'Not built');
      if (!current || current !== pair.source || kept.source !== pair.source || kept.pair !== pair.pair) return missing('build', 'The app changed since');
      if (pair.inputs !== await this.ports.packageInputs().catch(() => null)) return missing('build', 'Build inputs changed since');
      if (await this.ports.sha256(kept.apk).catch(() => null) !== kept.sha256) return missing('build', 'The package file is missing or changed');
      return { id, label, state: 'ready' };
    }
    if (id === 'test-package') {
      const kept = record.package;
      if (!kept) return missing('build', 'Not built');
      if (kept.inputs !== await this.ports.packageInputs().catch(() => null)) return missing('build', 'UI Kit or XR Build changed since');
      if (!running && await this.ports.sha256(kept.apk).catch(() => null) !== kept.sha256) return missing('build', 'The package file is missing');
      return { id, label, state: 'ready' };
    }
    if (id === 'test-install') {
      const built = await this.row('test-package', selection, fresh, running);
      if (built.state !== 'ready') return { id, label, state: 'blocked', detail: `Needs ${PREPARATION['test-package']} first` };
      const quest = await this.ports.quest().catch(error => ({ problem: (error as Error).message }));
      if ('problem' in quest) return { id, label, state: 'blocked', detail: `${quest.problem} to install` };
      const version = await this.ports.installed(quest.serial).catch(() => null);
      return version === record.package!.version ? { id, label, state: 'ready' } : missing('install', version ? 'Another version on this Quest' : 'Not on this Quest');
    }
    if (id === 'exe') {
      const exe = selection.exe;
      if (!exe) return { id, label, state: 'blocked', detail: 'Choose it under Run first' };
      const stat = await fs.promises.stat(exe.file).catch(() => null);
      if (!stat || stat.size !== exe.size || stat.mtimeMs !== exe.mtime) return { id, label, state: 'blocked', detail: 'It changed. Choose it again' };
      return this.identified?.exe.id === exe.id ? { id, label, state: 'ready' } : missing('verify', 'Not verified');
    }
    if (id === 'quest-wifi') {
      const wifi = await this.ports.wifi().catch(error => ({ ready: false, cable: false, reason: (error as Error).message }));
      return wifi.ready ? { id, label, state: 'ready' } : wifi.cable ? missing('setup', 'Not set up')
        : { id, label, state: 'blocked', detail: wifi.reason ? `${wifi.reason}` : 'Connect the Quest by USB to set it up' };
    }
    return { id, label, state: 'blocked', detail: 'Unknown preparation' };
  }

  /**
   * Starts a row's work as one job. Build goes on to install and verify the package when a Quest is on the cable, so one
   * press readies both rows.
   */
  async start(id: string, selection: PreparationSelection): Promise<StartedJob> {
    const ports = this.ports;
    const install = async (log: Log) => {
      const quest = await ports.quest();
      if ('problem' in quest) throw new Error(quest.problem);
      await ports.install(quest.serial, this.read().package!, log);
    };
    return ports.job(TITLES[id] ?? 'Prepare the test', async (log, parentSignal) => {
      const signal = parentSignal ?? new AbortController().signal;
      if (id === 'app-copy') {
        const source = await ports.digest(selection.app);
        if (!source) throw new Error('The chosen app is no longer in the workspace.');
        const copy = await ports.copy(selection.app, log), copied = await ports.digest(copy.id);
        if (!copied) throw new Error('Could not read the test copy.');
        this.write(record => { record.copies[selection.app] = { ...copy, source, copy: copied }; });
        this.digests.clear();
      } else if (id === 'environment-color-package' || id === 'environment-hdr-package') {
        const source = await ports.digest(selection.app);
        if (!source) throw new Error('The chosen app is no longer in the workspace.');
        const inputs = await ports.packageInputs();
        let pair = this.read().environments?.[selection.app];
        if (!pair || pair.source !== source || pair.inputs !== inputs) {
          pair = { source, inputs, pair: environmentPair(source) };
          this.write(record => { (record.environments ??= {})[selection.app] = pair!; });
        }
        const variant = id === 'environment-color-package' ? 'color' : 'hdr';
        if (!ports.buildEnvironment) throw new Error('Environment package preparation is unavailable.');
        const built = await ports.buildEnvironment(selection.app, source, pair.pair, variant, log, signal);
        signal.throwIfAborted();
        if (await ports.packageInputs() !== inputs) throw new Error('Build inputs changed during preparation.');
        this.write(record => { const current = record.environments?.[selection.app]; if (current?.pair === built.pair && current.source === built.source) current[variant] = built; });
      } else if (id === 'test-package') {
        const inputs = await ports.packageInputs(), built = await ports.build(log).catch(error => {
          const reason = diagnosticText((error as Error).message).replace(/^Headset package did not finish:\s*/i, '');
          throw new Error(`Package build failed: ${reason}`, { cause: error });
        });
        this.write(record => { record.package = { ...built, inputs }; });
        if (!('problem' in await ports.quest().catch(() => ({ problem: '' })))) await install(log);
        else log('Connect the Quest by USB, then Install it.');
      } else if (id === 'test-install') await install(log);
      else if (id === 'exe') {
        const exe = selection.exe;
        if (!exe) throw new Error('Choose the Windows executable under Run.');
        log(`Verifying ${path.basename(exe.file)}.`);
        this.identified = { exe, found: await ports.identify(exe.file) };
      } else if (id === 'quest-wifi') await ports.setUpWifi(log);
      else throw new Error('Unknown preparation.');
    });
  }

  /** What the check is handed at Play: the ready copy, package or verified executable the selection declares. */
  handoff(selection: PreparationSelection): Prepared {
    const record = this.read(), ids = preparationFor(selection.check, selection.platform, selection.part), prepared: Prepared = {};
    if (ids.includes('app-copy') && record.copies[selection.app]) { const { source: _source, copy: _copy, ...copy } = record.copies[selection.app]; prepared.copy = copy; }
    if (ids.includes('test-package') && record.package) { const { inputs: _inputs, ...built } = record.package; prepared.package = built; }
    const pair = record.environments?.[selection.app];
    if (ids.includes('environment-color-package') && pair?.color && pair.hdr) prepared.environmentPackages = { color: pair.color, hdr: pair.hdr };
    if (ids.includes('exe') && this.identified && this.identified.exe.id === selection.exe?.id) prepared.exe = this.identified.found;
    return prepared;
  }

  /**
   * After a run that ended on its own, the copy as the run left it is the one the next test reuses; a run that stopped
   * without ending (the panel closed) leaves the old digest, so its copy reads changed and asks for Prepare.
   */
  async settle(selection: PreparationSelection, signal?: AbortSignal) {
    const kept = this.read().copies[selection.app];
    if (!kept || !preparationFor(selection.check, selection.platform, selection.part).includes('app-copy')) return;
    const copy = await this.ports.digest(kept.id).catch(() => null);
    signal?.throwIfAborted();
    if (copy) this.write(record => { if (record.copies[selection.app]?.id === kept.id) record.copies[selection.app].copy = copy; });
    this.digests.clear();
  }
}
