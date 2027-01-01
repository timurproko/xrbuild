// What the Quest connection check (Debug Tests, docs/pc-checks.md) reads and concludes. Everything here is pure: the
// check passes in adb's, Windows' and the panel's own answers, so a test reads real-shaped text without a Quest.
import { headsetTimingLabel } from './wake-evidence.mjs';

// The panel's own split (headset-adb.ts parseDevices): an address with a port is Wi-Fi, anything else is the cable.
const WIFI_SERIAL = /^\d{1,3}(?:\.\d{1,3}){3}:\d+$/;
const ROW = /^(\S+)\s+(device|unauthorized|offline|no permissions\S*|connecting|authorizing|recovery|sideload|bootloader|host|detached)\b(.*)$/;
const DAEMON = /^\* daemon (?:not running; starting now(?: at tcp:\d+)?|started successfully)\s*\*?$/i;

/**
 * `adb devices -l` as rows that name no device: each serial or address becomes `USB 1`, `Wi-Fi 1` and so on, kept in
 * `labels` so one check names the same transport the same way throughout. Model, product and transport id stay: they
 * tell a Quest 3 from a Quest 2 and a reconnected transport from the same one, and identify no one.
 */
export function readInventory(stdout, labels = new Map()) {
  const rows = [];
  let daemon = false;
  for (const raw of String(stdout ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    if (DAEMON.test(line)) { daemon = true; continue; }
    const match = ROW.exec(line);
    if (!match) continue;
    const transport = WIFI_SERIAL.test(match[1]) ? 'wifi' : 'usb';
    if (!labels.has(match[1])) labels.set(match[1], `${transport === 'wifi' ? 'Wi-Fi' : 'USB'} ${[...labels.keys()].filter(serial => WIFI_SERIAL.test(serial) === (transport === 'wifi')).length + 1}`);
    const fields = Object.fromEntries([...match[3].matchAll(/(\w+):(\S+)/g)].map(field => [field[1], field[2]]));
    rows.push({ id: labels.get(match[1]), serial: match[1], transport, state: match[2], model: fields.model ?? '', product: fields.product ?? fields.device ?? '', transportId: fields.transport_id ?? null });
  }
  return { rows, daemon };
}

/** One inventory as log text, without serials or addresses. */
export function describeInventory({ rows, daemon }) {
  const listed = rows.length ? rows.map(row => `${row.id} ${row.state}${row.model ? ` (${row.model}${row.transportId ? `, transport ${row.transportId}` : ''})` : row.transportId ? ` (transport ${row.transportId})` : ''}`).join('; ') : 'no devices';
  return daemon ? `${listed} [adb started its server for this read]` : listed;
}

// The two fields the panel reads for sleep (headset-adb.ts readHeadsetPower). Only these words enter the log, never other
// device text; the check records them as they were and leaves deciding asleep to the panel.
const WAKEFULNESS = ['awake', 'asleep', 'dozing', 'dreaming'];
export function powerWords(text) {
  const found = /\bmWakefulness=(\w+)/.exec(String(text ?? ''))?.[1]?.toLowerCase();
  const meta = /(?:vr)?power[ _]?state\W+(sleep|standby|running)\b/i.exec(String(text ?? ''))?.[1]?.toLowerCase();
  return [WAKEFULNESS.includes(found) ? found : null, meta].filter(Boolean).join('/') || 'unrecognized';
}

/** `adb version` without the line that names the folder it is installed in. */
export const adbVersion = stdout => String(stdout ?? '').split(/\r?\n/).map(line => line.trim()).filter(line => /^(Android Debug Bridge version|Version) /.test(line)).join(', ') || 'unreadable';

/** The process listening on adb's port 5037 in `netstat -ano -p TCP`, or null when none listens. */
export function adbServerPid(netstat) {
  for (const line of String(netstat ?? '').split(/\r?\n/)) {
    const match = /^\s*TCP\s+127\.0\.0\.1:5037\s+\S+\s+LISTENING\s+(\d+)\s*$/i.exec(line);
    if (match) return Number(match[1]);
  }
  return null;
}

// Meta's USB vendor id; the ADB interface is the one Windows binds to the Android USB driver.
export const QUEST_USB = 'USB\\VID_2833';
/**
 * The Quest's USB functions as Windows lists them (Get-PnpDevice as JSON), present or remembered. An instance id ends
 * with the headset's serial or a port path: only the vendor, product and interface part before it is kept.
 */
export function readPnp(json) {
  if (json === null || json === undefined) return { available: false, entries: [] };
  let list;
  try { list = JSON.parse(String(json ?? '').trim() || '[]'); } catch { return { available: false, entries: [] }; }
  const entries = (Array.isArray(list) ? list : [list]).filter(item => item && typeof item === 'object').map(item => ({
    name: String(item.n ?? ''), cls: String(item.c ?? ''), status: String(item.s ?? ''), present: item.p === true,
    error: Number.isInteger(item.e) ? item.e : null, id: String(item.i ?? '').split('\\').slice(0, 2).join('\\'),
  })).filter(entry => entry.id.toUpperCase().startsWith(QUEST_USB));
  return { available: true, entries };
}
const isAdbInterface = entry => entry.cls === 'AndroidUsbDeviceClass' || /\bADB\b/i.test(entry.name);
/** Whether Windows has the Quest's ADB interface now: 'present', 'error' (present with a device error) or 'missing'. */
export function adbInterface(pnp) {
  if (!pnp.available) return 'unread';
  const adb = pnp.entries.filter(entry => entry.present && isAdbInterface(entry));
  if (!adb.length) return 'missing';
  return adb.some(entry => entry.status === 'OK' && !entry.error) ? 'present' : 'error';
}
export function describePnp(pnp) {
  if (!pnp.available) return 'Windows USB list: unread';
  if (!pnp.entries.length) return 'Windows USB list: no Meta USB device, present or remembered';
  return `Windows USB list: ${pnp.entries.map(entry => `${entry.name || entry.id} [${entry.cls || 'no class'}] ${entry.present ? 'present' : 'not present'}, ${entry.status || 'no status'}${entry.error ? `, error ${entry.error}` : ''} (${entry.id})`).join('; ')}`;
}

/**
 * Where a Cable miss lies, read before anything tries to recover it (the order the cable recovery plan sets): a usable
 * USB row in ADB that the panel did not show points at the panel; Windows holding the ADB interface while ADB lists no
 * usable USB row points at the ADB or driver path; Windows without the interface points below ADB.
 */
export function classifyMiss(inventory, pnp) {
  const usb = inventory.rows.filter(row => row.transport === 'usb'), state = usb.map(row => row.state);
  const adb = adbInterface(pnp);
  if (state.includes('device')) return { kind: 'panel', why: 'ADB listed the Quest on USB as ready while the panel read Cable as Disconnected: a panel or parser issue.' };
  if (state.some(s => s === 'unauthorized' || s.startsWith('no permissions'))) return { kind: 'debugging', why: `ADB listed the Quest on USB as ${state.join(', ')}: USB debugging was not allowed, not a lost connection.` };
  if (adb === 'present' || adb === 'error') return { kind: 'adb', why: `Windows had the Quest's ADB interface${adb === 'error' ? ' with a device error' : ''} while ADB listed it ${usb.length ? state.join(', ') : 'absent'}: the ADB or driver path.` };
  if (adb === 'missing') return { kind: 'windows', why: `Windows did not have the Quest's ADB interface${pnp.entries.some(entry => entry.present) ? ' (other Meta USB functions were present)' : ''}: below ADB (cable, port, the headset's USB mode or driver binding).` };
  return { kind: 'unknown', why: `ADB listed the Quest on USB as ${usb.length ? state.join(', ') : 'absent'}, and the Windows USB list could not be read, so the miss cannot be placed.` };
}

/** The label the Run card shows for one status answer (workflow-card.tsx): Asleep, Connected or Disconnected. */
export const badgeOf = status => status.quest?.asleep ? 'Asleep' : status.quest ? 'Connected' : 'Disconnected';

/**
 * What the panel logged about the transport during one Play, from its headset timing lines and notes: whether it waited
 * for a remembered Wi-Fi Quest, how it reached the Quest, and whether it switched the Quest's ADB to Wi-Fi (`tcpip`,
 * which restarts adbd and drops the USB transport for a moment).
 */
export function transportSteps(lines) {
  const labels = lines.map(headsetTimingLabel).filter(Boolean);
  const reached = lines.map(line => /\[panel\] Running on (.+?) over (the cable|Wi-Fi)$/.exec(line)).find(Boolean);
  return {
    waited: labels.includes('Wi-Fi Quest not answering'),
    tcpip: labels.includes('enable Wi-Fi ADB over USB') || lines.some(line => /\[panel\] Turning on ADB over Wi-Fi through the cable$/.test(line)),
    remembered: labels.includes('reconnect remembered Wi-Fi'),
    discovered: labels.includes('connect to USB-discovered Wi-Fi'),
    reached: reached ? { name: reached[1], over: reached[2] === 'the cable' ? 'cable' : 'wifi' } : null,
  };
}

// Only independently awake power evidence can contradict an Asleep badge.
export const AWAKE_LEGS = ['idle', 'awake', 'cable play', 'baseline'];
// Legs where the cable has been in for a while: the Run card should never read Disconnected. A replug, and Cable after a
// Wi-Fi Play, are judged on their own: the transport comes up again there.
export const PLUGGED_LEGS = [...AWAKE_LEGS, 'falling asleep', 'asleep', 'waking'];

const times = samples => samples.length ? `+${samples[0].t} s in ${samples[0].leg}` : '';
const legsOf = samples => [...new Set(samples.map(s => s.leg))].join(', ');
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Cable reads that went from a Quest to Disconnected while the cable stayed in, counted once per drop. */
export function drops(samples) {
  let count = 0, previous = null;
  for (const sample of samples.filter(s => s.connection === 'cable' && PLUGGED_LEGS.includes(s.leg) && s.badge !== 'Read failed')) {
    if (sample.badge === 'Disconnected' && previous && previous !== 'Disconnected') count++;
    previous = sample.badge;
  }
  return count;
}

// Each answer as the failed run states it when the readings answered no.
const NO = { stayed: 'Stays Connected while plugged in: no.', asleepRight: 'Asleep only when asleep: no.', playRight: 'Play blocked only on a real unplug: no.',
  wifiOpened: 'Wi-Fi Play opened the app: no.', recovered: 'Cable back after Wi-Fi without replugging: no.' };

/**
 * The answers the check exists for, each with the readings behind it, and `faults`: each answer the readings gave as no,
 * which makes the run failed. A recovery with no miss to recover from answers nothing.
 */
export function connectionVerdicts({ samples = [], plays = {}, wifi = null, recovery = null }) {
  const cable = samples.filter(s => s.connection === 'cable');
  const plugged = cable.filter(s => PLUGGED_LEGS.includes(s.leg));
  const failed = plugged.filter(s => s.badge === 'Read failed'), lost = plugged.filter(s => s.badge === 'Disconnected');
  const lines = [], answers = {};
  if (!plugged.length) lines.push('Stays Connected while plugged in: not measured (no Cable reads with the cable in).');
  else {
    answers.stayed = !lost.length;
    lines.push(answers.stayed
      ? `Stays Connected while plugged in: yes. ${plural(plugged.length, 'Cable read')} with the cable in (${legsOf(plugged)}), none Disconnected${failed.length ? `; ${plural(failed.length, 'read')} failed, which the Run card rides out once for a confirmed Cable` : ''}.`
      : `Stays Connected while plugged in: no. ${lost.length} of ${plural(plugged.length, 'Cable read')} with the cable in were Disconnected, in ${plural(drops(samples), 'drop')}, first ${times(lost)}${failed.length ? `; ${plural(failed.length, 'read')} failed` : ''}.`);
  }
  const awake = cable.filter(s => AWAKE_LEGS.includes(s.leg) && (/^awake(?:\/|$)/).test(s.power ?? '')), dark = cable.filter(s => s.leg === 'asleep');
  const wrongAsleep = awake.filter(s => s.badge === 'Asleep'), darkAsleep = dark.filter(s => s.badge === 'Asleep');
  if (!dark.length && !awake.length) lines.push('Asleep only when asleep: not measured (no Cable reads while awake or dark).');
  else {
    const words = [...new Set(dark.map(s => s.power).filter(Boolean))];
    answers.asleepRight = !wrongAsleep.length && (!dark.length || darkAsleep.length > 0);
    lines.push(`Asleep only when asleep: ${answers.asleepRight ? 'yes' : 'no'}. ${wrongAsleep.length ? `Asleep in ${plural(wrongAsleep.length, 'read')} while awake, first ${times(wrongAsleep)}. ` : `Never Asleep in ${plural(awake.length, 'read')} while awake. `}${!dark.length ? 'The dark-screen leg was not reached.' : darkAsleep.length ? `Asleep in ${darkAsleep.length} of ${plural(dark.length, 'read')} while asleep, first +${darkAsleep[0].t} s.` : `Never Asleep in ${plural(dark.length, 'read')} while asleep`}${dark.length && !darkAsleep.length ? ` (power words read: ${words.join(', ') || 'none'}).` : ''}`);
  }
  const { plugged: plug, unplugged } = plays;
  if (!plug && !unplugged) lines.push('Play blocked only on a real unplug: not measured.');
  else {
    answers.playRight = (!plug || plug.admitted) && (!unplugged || !unplugged.admitted);
    const parts = [plug ? (plug.admitted ? `Cable Play reached the Quest with the cable in${plug.ended ? `, then the run ended (${plug.ended})` : ''}` : `Cable Play was refused with the cable in: ${plug.reason}`) : 'Cable Play with the cable in was not tried',
      unplugged ? (unplugged.admitted ? 'Cable Play still reached a Quest after the unplug' : `Cable Play was refused after the unplug: ${unplugged.reason}`) : 'Cable Play after the unplug was not tried'];
    lines.push(`Play blocked only on a real unplug: ${answers.playRight ? 'yes' : 'no'}. ${parts.join('; ')}.`);
  }
  if (!wifi) lines.push('Wi-Fi Play on a sleeping or unreachable Quest: not measured.');
  else {
    answers.wifiOpened = !!wifi.lane;
    const woke = wifi.attempt.qualified ? 'Play woke it (qualified attempt)' : wifi.attempt.asleep ? `the wake was not qualified: ${wifi.attempt.reason}` : `no wake was needed: ${wifi.attempt.reason}`;
    lines.push(`Wi-Fi Play on a sleeping or unreachable Quest: ${wifi.steps.waited ? `Play waited for the Quest to answer (${wifi.answeredBy})` : 'the Quest answered at once, so Play did not wait'}; ${woke}; ${wifi.lane ? `it opened the app (${wifi.lane})` : `it did not open the app${wifi.error ? `: ${wifi.error}` : ''}`}.`);
  }
  if (!recovery) lines.push('Cable back after Wi-Fi without replugging: not measured.');
  else {
    answers.recovered = recovery.miss ? recovery.recovered : null;
    lines.push(recovery.miss
      ? `Cable back after Wi-Fi without replugging: ${recovery.recovered ? `yes, ${recovery.recovered}` : 'no'}. Miss: ${recovery.miss.why}`
      : `Cable back after Wi-Fi without replugging: the miss did not recur (Cable read Connected ${recovery.connectedBy}), so its cause and recovery are unverified.`);
    if (recovery.played && !recovery.tcpip) lines.push('The Wi-Fi Play in Recovery found ADB over Wi-Fi already on, so it did not restart the Quest\'s ADB: the leg that caused the miss was not exercised.');
  }
  const faults = Object.keys(NO).filter(key => answers[key] === false || key === 'recovered' && recovery?.miss && !recovery.recovered).map(key => NO[key]);
  return { lines, answers, faults };
}

/**
 * What the panel decides from power words (headset-adb.ts readHeadsetPower), so a wait for sleep or wake reads the same
 * words: Meta's sleep or standby and Android's asleep or dozing are asleep, running and awake are awake.
 */
export function powerState(words) {
  const text = String(words ?? '');
  if (/(?:^|\/)(?:asleep|dozing|sleep|standby)(?:\/|$)/.test(text)) return 'asleep';
  if (/(?:^|\/)(?:awake|running)(?:\/|$)/.test(text)) return 'awake';
  return 'unknown';
}

const mmss = seconds => `${Math.floor(seconds / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}`;
export const wornLimit = 300;

/**
 * The lines XR2-1314's plan adds to the results: who slept and woke the Quest, what the unworn app did, the app that drew
 * and how long the headset was worn. `found` holds what each step measured; a step that did not run says nothing.
 */
export function sourceLines({ cable = null, wifi = null, wornS = null }) {
  const lines = [];
  const how = source => source === 'its own' ? 'by itself' : source ? `by ${source}` : 'not at all';
  const sleeps = [cable && `Cable: ${how(cable.sleep)}`, cable?.appSleep !== undefined && `Cable with the app open: ${how(cable.appSleep)}`, wifi && `Wi-Fi: ${how(wifi.sleep)}`].filter(Boolean);
  if (sleeps.length) lines.push(`Quest sleep: ${sleeps.join('; ')}.`);
  if (cable?.wake !== undefined) lines.push(`Quest wake (Cable): ${how(cable.wake)}.`);
  if (wifi?.unworn) {
    const u = wifi.unworn;
    lines.push(u.phase === 'running' && !u.endedAtS
      ? `Wi-Fi, app unworn for ${u.seconds} s after its first frame: the run stayed running and the frame lease was current in ${u.lease} of ${u.reads} reads; power read ${u.power.join(', ') || 'nothing'}.`
      : `Wi-Fi, app unworn after its first frame: the run ended (${u.phase}) ${u.endedAtS} s in; the frame lease was current in ${u.lease} of ${u.reads} reads.`);
  }
  const drew = [cable?.drewIn && `Cable: ${cable.drewIn}`, wifi?.lane && `Wi-Fi: ${wifi.lane}`].filter(Boolean);
  if (drew.length) lines.push(`App that drew: ${drew.join('; ')}.`);
  if (wornS !== null && wornS !== undefined) lines.push(`Worn: ${mmss(wornS)} of the ${mmss(wornLimit)} allowed.`);
  return lines;
}
