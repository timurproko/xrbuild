// What the Disconnected press on a Cable Run does once adb lists no USB Quest: it reads Windows' own USB list for the
// Quest, places the miss, tries the one software recovery that fits when nothing else uses adb, and returns one short
// line for the Run row and one log line without serials. A Windows rescan or device restart needs an administrator, so
// where no software way exists the line asks for the one step a person can take.
import { execFile } from 'node:child_process';
import { HEADSET_USB_ABSENT, HEADSET_USB_ADB_LOST, HEADSET_USB_BUSY, HEADSET_USB_DEBUGGING_OFF, HEADSET_USB_FAILED, HEADSET_USB_NOT_BACK,
  HEADSET_USB_UNREAD } from '../ui/shared/models/headset-notices.ts';
import { isQuest, parseDevices, type AdbDevice, type AdbResult, type AdbRun, type HeadsetStatus } from './headset-adb.ts';

// Meta's USB vendor id. Read-only: the Quest's USB functions, present or remembered (the Quest connection check's reading).
const QUEST_PNP = "$ErrorActionPreference='SilentlyContinue'; ConvertTo-Json -Compress -InputObject @(Get-PnpDevice -InstanceId 'USB\\VID_2833*' | ForEach-Object { [pscustomobject]@{ n=$_.FriendlyName; c=$_.Class; s=$_.Status; p=$_.Present; e=[int]$_.ConfigManagerErrorCode; i=$_.InstanceId } })";

export interface QuestUsbEntry { name: string; cls: string; status: string; present: boolean; error: number | null; id: string }
/** Windows' USB list for the Quest; `entries` is null when it could not be read. */
export interface QuestUsb { entries: QuestUsbEntry[] | null }

/**
 * Get-PnpDevice's answer as entries. An instance id ends with the headset's serial or a port path: only the vendor,
 * product and interface part before it is kept.
 */
export function readQuestUsb(json: string | null): QuestUsb {
  if (json === null) return { entries: null };
  let list: unknown;
  try { list = JSON.parse(json.trim() || '[]'); } catch { return { entries: null }; }
  const items = (Array.isArray(list) ? list : [list]).filter((item): item is Record<string, unknown> => !!item && typeof item === 'object');
  return { entries: items.map(item => ({
    name: String(item.n ?? ''), cls: String(item.c ?? ''), status: String(item.s ?? ''), present: item.p === true,
    error: Number.isInteger(item.e) ? item.e as number : null, id: String(item.i ?? '').split('\\').slice(0, 2).join('\\'),
  })).filter(entry => entry.id.toUpperCase().startsWith('USB\\VID_2833')) };
}

/** Reads the list on Windows; elsewhere, or when PowerShell does not answer in time, it is unread. */
export const windowsQuestUsb = (): Promise<QuestUsb> => process.platform !== 'win32' ? Promise.resolve({ entries: null }) : new Promise(resolve =>
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', QUEST_PNP], { windowsHide: true, timeout: 8_000, encoding: 'utf8', maxBuffer: 1 << 20 },
    (error, stdout) => resolve(readQuestUsb(error ? null : String(stdout)))));

/**
 * Where Windows has the Quest: `adb` when its ADB interface is present and working, `failed` when an interface is present
 * with a device error, `no-adb` when the Quest is present without its ADB interface, `absent` when nothing of it is
 * present, `unread` when the list could not be read.
 */
export type QuestUsbCase = 'adb' | 'failed' | 'no-adb' | 'absent' | 'unread';
const isAdbInterface = (entry: QuestUsbEntry) => entry.cls === 'AndroidUsbDeviceClass' || /\bADB\b/i.test(entry.name);
export function questUsbCase({ entries }: QuestUsb): QuestUsbCase {
  if (!entries) return 'unread';
  const present = entries.filter(entry => entry.present), working = (entry: QuestUsbEntry) => entry.status === 'OK' && !entry.error;
  if (!present.length) return 'absent';
  // Another function's error, such as a missing driver for a Meta PC app's interface, does not stop adb.
  const adb = present.filter(isAdbInterface);
  if (adb.length) return adb.some(working) ? 'adb' : 'failed';
  return present.some(working) ? 'no-adb' : 'failed';
}

export interface CablePress {
  run: AdbRun;
  /** The pinned adb, to tell the panel's own server from another copy's. */
  exe: string | null;
  windows: Promise<QuestUsb>;
  /** No Run, job or Debug test uses adb, so a recovery that drops its links hurts nothing. */
  idle: () => boolean;
  /** A fresh Cable status. */
  read: () => Promise<HeadsetStatus>;
}

const RECOVERY_MS = 6_000;

/** `adb devices -l` for the log: USB 1, Wi-Fi 1 in place of serials and addresses; the model is kept. */
export function describeDevices(devices: AdbDevice[]): string {
  const count = { usb: 0, wifi: 0 };
  return devices.map(device => `${device.transport === 'usb' ? 'USB' : 'Wi-Fi'} ${++count[device.transport]} ${device.state}${device.model ? ` (${device.model})` : ''}`).join(', ') || 'no devices';
}
function describeNotices(result: AdbResult): string {
  const text = `${result.stdout}\n${result.stderr}`;
  const mismatch = /server version \((\d+)\) doesn't match this client \((\d+)\)/i.exec(text);
  return mismatch ? `, replaced a server of adb protocol ${mismatch[1]}` : /daemon (?:not running|started successfully)/i.test(text) ? ', started its server' : '';
}
/** `adb server-status`: the server's version and whether it runs from the panel's own adb. */
function describeServer(result: AdbResult, exe: string | null): string {
  if (result.code !== 0) return 'unread';
  const version = /^\s*version:\s*"([^"]+)"/m.exec(result.stdout)?.[1];
  const backend = /^\s*usb_backend:\s*(\w+)/m.exec(result.stdout)?.[1];
  const from = /^\s*executable_absolute_path:\s*"((?:[^"\\]|\\.)*)"/m.exec(result.stdout)?.[1]?.replace(/\\(.)/g, '$1');
  const same = from && exe ? from.toLowerCase() === exe.toLowerCase() : null;
  return `${version ?? 'version unread'}${backend ? `, USB ${backend}` : ''}${same === null ? '' : same ? ', this panel\'s adb' : ', another adb copy'}`;
}
export function describeWindows({ entries }: QuestUsb): string {
  if (!entries) return 'unread';
  if (!entries.length) return 'no Meta USB device, present or remembered';
  return entries.map(entry => `${entry.name || 'unnamed'} ${entry.present ? 'present' : 'remembered'} ${entry.status || 'no status'}${entry.error ? ` error ${entry.error}` : ''} (${entry.id.replace(/^USB\\/i, '')})`).join('; ');
}

/**
 * The press after the panel's own read and offline reconnect. When Cable still has no Quest and no problem to show, it
 * places the miss and tries the recovery that fits. Returns the status to show, with `usbNotice` when the Quest is still
 * missing, and the line the panel logs for every press.
 */
export async function recoverCable(found: HeadsetStatus, press: CablePress): Promise<{ status: HeadsetStatus; line: string }> {
  const listed = await press.run(['devices', '-l'], { timeoutMs: 3_000 });
  const devices = listed.code === 0 ? parseDevices(listed.stdout) : null;
  const server = describeServer(await press.run(['server-status'], { timeoutMs: 3_000 }), press.exe);
  const usb = await press.windows, where = questUsbCase(usb);
  const wifi = devices?.filter(device => device.transport === 'wifi' && device.state === 'device' && isQuest(device)) ?? [];
  /** Reads Cable again until the Quest is back or the recovery's time is up. */
  const back = async () => {
    for (const end = Date.now() + RECOVERY_MS; ; await new Promise(resolve => setTimeout(resolve, 500))) {
      const status = await press.read();
      if (status.quest || status.problem || Date.now() > end) return status;
    }
  };
  let status = found, action = 'none', notice: string | undefined;
  if (found.quest || found.problem) { /* adb answered: nothing to recover */ }
  else if (where === 'adb') {
    if (!press.idle()) { action = 'none, adb in use'; notice = HEADSET_USB_BUSY; }
    else {
      // Every adb client and transport drops until the server is back; a fresh server looks for USB devices again.
      await press.run(['kill-server'], { timeoutMs: 3_000 });
      const started = await press.run(['start-server'], { timeoutMs: 8_000 });
      action = `adb server restarted${started.code === 0 ? '' : ' (start did not confirm)'}`;
      status = await back();
      notice = HEADSET_USB_ADB_LOST;
    }
  } else if (where === 'unread') notice = HEADSET_USB_UNREAD;
  else if (wifi.length === 1 && press.idle()) {
    // adbd restarts in USB mode, and the Quest presents itself on the cable again the way a replug does.
    const sent = await press.run(['-s', wifi[0].serial, 'usb'], { timeoutMs: 3_000 });
    action = `asked the Wi-Fi Quest to restart adb on USB${sent.code === 0 ? '' : ' (it did not confirm)'}`;
    status = await back();
    notice = HEADSET_USB_NOT_BACK;
  } else {
    if (wifi.length === 1) action = 'none, adb in use';
    notice = where === 'no-adb' ? HEADSET_USB_DEBUGGING_OFF : where === 'failed' ? HEADSET_USB_FAILED : HEADSET_USB_ABSENT;
  }
  const missing = !status.quest && !status.problem && notice;
  const result = status.quest ? (status.quest.asleep ? 'Asleep' : 'Connected') : status.problem ? `problem: ${status.reason}` : `Disconnected: ${notice ?? status.reason}`;
  const line = `adb: ${devices ? describeDevices(devices) : `unread (exit ${listed.code})`}${describeNotices(listed)} | server: ${server} | Windows: ${describeWindows(usb)} | case: ${found.quest || found.problem ? 'adb answered' : where} | action: ${action} | result: ${result}`;
  return { status: missing ? { ...status, usbNotice: notice } : status, line };
}
