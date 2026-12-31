/**
 * Microphone capture: an AudioWorklet turns what the microphone hears into 100 ms chunks of 16 kHz mono floats, the format
 * TinyASR and TinyLID read. The worklet does the work on the audio thread, so a busy page cannot make the audio stutter.
 */

export type MicrophoneFailure = 'denied' | 'missing' | 'busy' | 'unsupported' | 'insecure' | 'failed';

/** Why the microphone could not be opened, in words the app can show. */
export const MICROPHONE_MESSAGES: Record<MicrophoneFailure, string> = {
  denied: 'Microphone access was refused',
  missing: 'No microphone was found',
  busy: 'The microphone is in use by another program',
  unsupported: 'This browser cannot capture audio',
  insecure: 'The microphone needs a secure page',
  failed: 'The microphone could not be opened',
};

export class MicrophoneError extends Error {
  constructor(readonly reason: MicrophoneFailure, detail?: string) { super(detail ? `${MICROPHONE_MESSAGES[reason]} (${detail})` : MICROPHONE_MESSAGES[reason]); }
}

/** Maps what `getUserMedia` rejects with to a reason. A refused permission and a blocked page are told apart. */
export function microphoneFailure(error: unknown): MicrophoneFailure {
  const name = (error as { name?: string } | null)?.name;
  switch (name) {
    case 'NotAllowedError': case 'PermissionDeniedError': return 'denied';
    case 'SecurityError': return 'insecure';
    case 'NotFoundError': case 'DevicesNotFoundError': case 'OverconstrainedError': return 'missing';
    case 'NotReadableError': case 'TrackStartError': case 'AbortError': return 'busy';
    default: return 'failed';
  }
}

/** Samples per chunk handed on: 100 ms at 16 kHz. */
export const CHUNK_SAMPLES = 1600;
export const CAPTURE_RATE = 16000;

// The processor resamples by averaging when the context runs faster than 16 kHz, so a browser that ignores the requested
// rate still delivers what the recogniser reads. Posting the buffer transfers it: no copy, no allocation per block.
const WORKLET = `
class Capture extends AudioWorkletProcessor {
  constructor() { super(); this.out = new Float32Array(${CHUNK_SAMPLES}); this.filled = 0; this.phase = 0; this.ratio = sampleRate / ${CAPTURE_RATE}; this.sum = 0; this.count = 0; }
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel) return true;
    for (let i = 0; i < channel.length; i++) {
      this.sum += channel[i]; this.count++; this.phase++;
      if (this.phase >= this.ratio) {
        this.phase -= this.ratio;
        this.out[this.filled++] = this.sum / this.count; this.sum = 0; this.count = 0;
        if (this.filled === this.out.length) { this.port.postMessage(this.out, [this.out.buffer]); this.out = new Float32Array(${CHUNK_SAMPLES}); this.filled = 0; }
      }
    }
    return true;
  }
}
registerProcessor('voice-capture', Capture);
`;

export interface MicrophoneOptions {
  mediaDevices?: Pick<MediaDevices, 'getUserMedia'> & Partial<Pick<MediaDevices, 'enumerateDevices'>> | undefined;
  /** A test can pass its own context factory; the default asks the browser for one at 16 kHz. */
  createContext?: () => AudioContext;
}

/** The id of the audio input whose label is `name`, or null when it is not connected or the labels are hidden. */
async function findInputId(devices: MicrophoneOptions['mediaDevices'], name: string): Promise<string | null> {
  const list = await devices?.enumerateDevices?.().catch(() => []) ?? [];
  return list.find(entry => entry.kind === 'audioinput' && entry.label === name)?.deviceId ?? null;
}

/** Opens the microphone on `start` and closes it on `stop`. The browser's own permission prompt is the user's consent. */
export function createMicrophone(options: MicrophoneOptions = {}) {
  let fellBack = false;
  let stream: MediaStream | null = null, context: AudioContext | null = null, node: AudioWorkletNode | null = null;
  const stop = () => {
    node?.port.close(); node?.disconnect();
    stream?.getTracks().forEach(track => track.stop());
    void context?.close().catch(() => undefined);
    stream = null; context = null; node = null;
  };
  return {
    get active() { return node !== null; },
    /** True when the chosen microphone was not found and the system default was opened instead. */
    get fellBack() { return fellBack; },
    /** `device` is `default` or `device:<name>`: the name is matched against the labels the browser lists. */
    async start(onChunk: (pcm: Float32Array) => void, device = 'default'): Promise<void> {
      if (node) return;
      if (typeof isSecureContext === 'boolean' && !isSecureContext) throw new MicrophoneError('insecure');
      const devices = options.mediaDevices ?? (typeof navigator === 'undefined' ? undefined : navigator.mediaDevices);
      if (!devices?.getUserMedia) throw new MicrophoneError('unsupported');
      const processing = { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true };
      fellBack = false;
      try {
        // Echo cancellation and noise suppression help a person talking to a headset's or laptop's microphone.
        stream = await devices.getUserMedia({ audio: processing });
        if (device.startsWith('device:')) {
          // Labels are listed only once the page has permission, so the chosen name is looked up after the first stream opened.
          const id = await findInputId(devices, device.slice('device:'.length));
          if (id && id !== stream.getAudioTracks()[0]?.getSettings().deviceId) {
            stream.getTracks().forEach(track => track.stop());
            stream = await devices.getUserMedia({ audio: { ...processing, deviceId: { exact: id } } });
          } else fellBack = !id;
        }
      } catch (error) { throw new MicrophoneError(microphoneFailure(error), (error as { message?: string })?.message); }
      if (typeof AudioWorkletNode === 'undefined') { stop(); throw new MicrophoneError('unsupported'); }
      try {
        context = options.createContext?.() ?? new AudioContext({ sampleRate: CAPTURE_RATE });
        const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
        try { await context.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
        node = new AudioWorkletNode(context, 'voice-capture', { numberOfInputs: 1, numberOfOutputs: 0 });
        node.port.onmessage = event => onChunk(event.data as Float32Array);
        context.createMediaStreamSource(stream).connect(node);
        if (context.state === 'suspended') await context.resume();
      } catch (error) { stop(); throw new MicrophoneError('failed', (error as { message?: string })?.message); }
    },
    stop,
  };
}
