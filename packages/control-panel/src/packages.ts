// Built packages in builds/ (design D8): builds/<channel>/<version>/<file>.zip, so versions named alike never collide,
// and the earlier flat builds/<channel>/<file>.zip, which stays listed, deletable and counted where it is. The identity
// is read from each zip's package.json with Windows' own tar (bsdtar): .NET's ZipArchive rejects the DotNetZip zips.
import { execFile } from 'node:child_process';
import { watch, type FSWatcher } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

export interface BuiltPackage {
  /** Package channel folder under builds/ (`desktop`, `cx`, `quest`, ...); empty for legacy root files. */
  channel: string;
  /** Version folder inside the channel (`0.1.1`); empty for a package in the earlier flat layout. */
  folder: string;
  file: string;
  path: string;
  id: string | null;
  title: string | null;
  version: string | null;
  sizeBytes: number;
  builtMs: number;
  error: string | null;
}

const CHANNEL = /^[a-z0-9-]+$/;
/** A version folder name: dotted numbers as package versions use them, so never a separator or a dots-only name. */
const VERSION_FOLDER = /^\d{1,9}(?:\.\d{1,9}){1,3}$/;
export const versionFolder = (value: unknown): value is string => typeof value === 'string' && VERSION_FOLDER.test(value);

/** The folder a build of this version publishes into: builds/<channel>/<version>. */
export function packageOutput(builds: string, channel: string, version: string): string {
  if (!CHANNEL.test(channel)) throw new Error(`Unsafe package channel ${JSON.stringify(channel)}`);
  if (!versionFolder(version)) throw new Error(`Unsafe package version folder ${JSON.stringify(version)}: use dotted numbers, e.g. 1.0.0`);
  return path.join(builds, channel, version);
}

const TAR = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');

/** package.json of a zip, as text. */
export function readZipEntry(zip: string, entry: string, tar = TAR): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(tar, ['-xOf', zip, entry], { windowsHide: true, maxBuffer: 16 * 1024 * 1024 }, (err, stdout) => {
      if (err) reject(err);
      else resolve(stdout);
    });
  });
}

export class PackageList {
  private readonly cache = new Map<string, { key: string; pkg: BuiltPackage }>();
  private readonly outDir: string;
  private readonly read: typeof readZipEntry;

  constructor(outDir: string, read = readZipEntry) {
    this.outDir = outDir;
    this.read = read;
  }

  async list(): Promise<BuiltPackage[]> {
    const files: Array<{ channel: string; folder: string; name: string; file: string }> = [];
    let entries;
    try { entries = await fs.readdir(this.outDir, { withFileTypes: true }); }
    catch { return []; }
    for (const entry of entries) {
      if (entry.isFile() && entry.name.toLowerCase().endsWith('.zip')) files.push({ channel: '', folder: '', name: entry.name, file: path.join(this.outDir, entry.name) });
      if (!entry.isDirectory() || !CHANNEL.test(entry.name)) continue;
      const channel = entry.name;
      const root = path.join(this.outDir, channel);
      for (const item of await fs.readdir(root, { withFileTypes: true }).catch(() => [])) {
        if (item.isFile() && item.name.toLowerCase().endsWith('.zip')) files.push({ channel, folder: '', name: item.name, file: path.join(root, item.name) });
        // A version folder holds that version's packages; other folders (.delivery-*, .verified-*) are not packages.
        if (!item.isDirectory() || !versionFolder(item.name)) continue;
        for (const name of await fs.readdir(path.join(root, item.name)).catch(() => [] as string[])) {
          if (name.toLowerCase().endsWith('.zip')) files.push({ channel, folder: item.name, name, file: path.join(root, item.name, name) });
        }
      }
    }
    const out: BuiltPackage[] = [];
    for (const { channel, folder, name, file } of files) {
      const st = await fs.stat(file).catch(() => null);
      if (!st?.isFile()) continue;
      const key = `${st.size}:${st.mtimeMs}`;
      const hit = this.cache.get(file);
      if (hit?.key === key) {
        out.push(hit.pkg);
        continue;
      }
      const pkg: BuiltPackage = { channel, folder, file: name, path: file, id: null, title: null, version: null, sizeBytes: st.size, builtMs: st.mtimeMs, error: null };
      try {
        const j = JSON.parse(await this.read(file, 'package.json')) as { id?: string; title?: string; version?: string };
        pkg.id = j.id ?? null;
        pkg.title = j.title ?? null;
        pkg.version = j.version ?? null;
      } catch (e) {
        pkg.error = `cannot read package.json: ${(e as Error).message.split('\n')[0]}`;
      }
      this.cache.set(file, { key, pkg });
      out.push(pkg);
    }
    return out.sort((a, b) => b.builtMs - a.builtMs);
  }

  /**
   * Deletes one package by channel, version folder (empty for the flat layout) and listed file name, never a path
   * outside builds/. The last package of a version takes its then empty version folder with it.
   */
  async delete(channel: string, file: string, folder = ''): Promise<boolean> {
    if ((channel && !CHANNEL.test(channel)) || (folder && (!channel || !versionFolder(folder))) || path.basename(file) !== file || !file.toLowerCase().endsWith('.zip')) return false;
    const target = path.join(this.outDir, channel, folder, file);
    try { await fs.unlink(target); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
      throw error;
    }
    this.cache.delete(target);
    // Removing a folder that still holds anything fails, and that is the intent: only an empty version folder goes.
    if (folder) await fs.rmdir(path.join(this.outDir, channel, folder)).catch(() => {});
    return true;
  }

  /** Version of a package with this identity in the selected channel, if one exists. */
  async versionOf(id: string, channel?: string): Promise<string | null> {
    return (await this.list()).find((p) => p.id === id && (channel === undefined || p.channel === channel))?.version ?? null;
  }

  /**
   * Calls `changed` shortly after a package file appears or goes in the builds folder, also when that happens outside
   * the panel (deleted in Explorer). Showing pages writes nothing: a folder not made yet is looked for again until a
   * build makes it, and a lost watch is re-armed. Returns the stop.
   */
  watch(changed: () => void): () => void {
    let watcher: FSWatcher | null = null, debounce: NodeJS.Timeout | undefined, retry: NodeJS.Timeout | undefined, stopped = false;
    const notify = () => { clearTimeout(debounce); debounce = setTimeout(changed, 200); debounce.unref?.(); };
    const arm = async () => {
      if (stopped) return;
      try {
        await fs.stat(this.outDir);
        if (stopped) return;
        watcher = watch(this.outDir, { recursive: true }, notify);
        watcher.unref();
        watcher.on('error', () => { watcher?.close(); watcher = null; notify(); again(); });
      } catch { again(); }
    };
    const again = () => { clearTimeout(retry); retry = setTimeout(() => void arm(), 2000); retry.unref?.(); };
    void arm();
    return () => { stopped = true; clearTimeout(debounce); clearTimeout(retry); watcher?.close(); watcher = null; };
  }

  /** Every version of this identity still in the selected channel (a deleted package no longer counts). */
  async versionsOf(id: string, channel?: string): Promise<string[]> {
    return (await this.list()).filter((p) => p.id === id && (channel === undefined || p.channel === channel) && p.version).map((p) => p.version!);
  }
}
