// The recording controls of the retained recorder API: Start recording, Export, Replay and Import. Each button is
// hidden until hands-recorder.js has something for it to do.
import type { ReactNode } from 'react';
import { mountInto } from '../../shared/mount.tsx';

export function RecorderActions(): ReactNode {
  return (
    <>
      <button type="button" data-record hidden>Start recording</button>
      <button type="button" data-save hidden>Export</button>
      <button type="button" data-replay hidden>Replay</button>
      <button type="button" data-import hidden>Import hand session</button>
      <input type="file" data-file accept=".xrbhands,.json" hidden />
    </>
  );
}

/** A container holding the controls, for `mountProviderRecorder({ actions })`. */
export function recorderActions(): HTMLDivElement {
  const actions = document.createElement('div');
  mountInto(actions, <RecorderActions />);
  return actions;
}
