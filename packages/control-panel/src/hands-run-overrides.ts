import { createHash } from 'node:crypto';
import { handProfile } from '../../runtime/src/hand-profile.ts';
import { handDrawing, type HandDrawing } from '../../runtime/src/hand-profile-control.ts';
import { meshChoice, type MeshChoice } from './hand-mesh-state.ts';
import { correctionChoice } from './hand-correction-state.ts';
import { HttpError } from './http.ts';
import type { HandProviderKey } from './hand-providers.ts';
import type { HandsState } from './hands-state.ts';
import type { LiveHands } from './hands-live.ts';

export interface HandsRunContext { projectId: string; projectName: string; presetId: string; presetName: string }
export const isRunHandsId = (id: unknown): id is string => typeof id === 'string' && id.startsWith('run:');
/** Volatile editor state. No file writer, preset reference or project mutation is available here. */
export class HandsRunOverrides {
  readonly id: string;
  private state: HandsState;
  private sequence = 0;
  drawing: HandDrawing = { skeleton: true, mesh: true, meshStyle: null };
  readonly live: LiveHands;
  readonly context: HandsRunContext;
  constructor(live: LiveHands, provider: HandProviderKey | null, postprocessing: unknown, context: HandsRunContext, correction?: unknown) {
    this.live = live; this.context = structuredClone(context);
    this.id = `run:${live.envelope.runId}`;
    const profile = structuredClone(live.envelope.profile);
    this.state = { exists: true, provider: structuredClone(provider), revision: live.envelope.revision,
      profile, raw: { ...profile, postprocessing: structuredClone(meshChoice(postprocessing)), correction: structuredClone(correctionChoice(correction)) } };
  }
  read() {
    const state = structuredClone(this.state);
    return { id: this.id, name: this.context.presetName, provider: state.provider, profile: state.profile,
      postprocessing: state.raw.postprocessing as MeshChoice, correction: correctionChoice(state.raw.correction), missing: false, state };
  }
  write(revision: unknown, update: (state: HandsState) => Record<string, unknown>): HandsState {
    if (revision !== this.state.revision) throw new HttpError(409, 'Running Hands changed; reload before applying');
    const raw = { ...this.state.raw, ...update(structuredClone(this.state)) };
    if (raw.provider !== undefined && JSON.stringify(raw.provider) !== JSON.stringify(this.state.provider))
      throw new HttpError(409, 'The running source is fixed. Stop the app before choosing another provider.');
    const profile = handProfile(raw), choice = meshChoice(raw.postprocessing);
    const next = createHash('sha256').update(`${this.id}:${++this.sequence}:${JSON.stringify(raw)}`).digest('hex');
    this.state = { ...this.state, revision: next, profile, raw: { ...raw, postprocessing: choice } };
    return structuredClone(this.state);
  }
  setDrawing(patch: unknown): HandsState {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new HttpError(400, 'Drawing overrides must be an object');
    let drawing: HandDrawing;
    try { drawing = handDrawing({ ...this.drawing, ...patch }); }
    catch (error) { throw new HttpError(400, (error as Error).message); }
    const state = this.write(this.state.revision, () => ({}));
    this.drawing = drawing;
    return state;
  }
}
