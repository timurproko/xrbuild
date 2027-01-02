// What the camera tests (Camera recording, Turn wait and Tracker tuning) do before they record or replay: close the app
// XR Build runs once the person agrees, and find the kept Camera recording a replay reads.
import fs from 'node:fs';
import path from 'node:path';
import { YES_NO, isYes } from './answers.mjs';
import { context } from './execution.mjs';
import { askObservation } from './observations.mjs';

/** The files under a folder and their bytes, counted through its subfolders. */
export function folderSize(folder) {
  let files = 0, bytes = 0;
  for (const entry of fs.readdirSync(folder, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile()) continue;
    files++;
    bytes += fs.statSync(path.join(entry.parentPath, entry.name)).size;
  }
  return { files, bytes };
}

/**
 * Closes the app XR Build runs before a camera test records or replays: the recorder opens the cameras itself, and a
 * replay's host measures with the graphics card to itself. With a person there it asks first, since the app may hold
 * unsaved work; No ends the test and leaves the app running. `run` is the check's AppRun.
 */
export async function closeRunningApp(run, step, why) {
  step(`closing any app XR Build is running, so ${why}`);
  const state = await run.state();
  if (state.phase === 'idle') return;
  const name = state.projectName ?? state.projectId;
  if (context().answer && !isYes(await askObservation(context(), `Close ${name} so ${why}? Save your work in it first.`, YES_NO))) throw new Error(`${name} is still running: the test needs it closed.`);
  run.note(`Closing ${name}, which XR Build is running.`);
  await run.stopRun(state);
}

/** The kept Camera recording Prerequisites found at Play, which a replay test reads: its folder, files and bytes. */
export function keptRecording(run, options, quiet = false) {
  const folder = options.prepared?.recording;
  if (!folder || !fs.existsSync(folder)) throw new Error('No Camera recording is kept. Run Camera recording, then run this again.');
  if (!quiet) run.note(`Recording: ${folder}, from the newest Camera recording.`);
  return { folder, ...folderSize(folder) };
}
