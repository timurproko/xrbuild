// Host channel wire format (little endian), shared with native providers and recordings.
// Every message starts with a 16-byte header:
//   u8 type, u8 version, u16 reserved, u32 seq, f64 hostTimeMs
// Version 2 (plugins): the hands header carries the provider's capabilities, the input states are
// neutral, and debug images are labelled. Version 1 messages (older hosts, old recordings) still decode.

export const MSG_EYES = 1;
export const MSG_HANDS = 2;
export const MSG_STATUS = 3;
export const MSG_VIEW = 4;
/** v2: the station's configure parameters (JSON) */
export const MSG_PLATFORM = 5;
/** Managed mono camera projection: 0 Perspective, 1 Orthographic. */
export const MSG_PROJECTION = 6;
/** Debug images: MSG_DEBUG_IMAGE + stream (0..7) */
export const MSG_DEBUG_IMAGE = 10;
export const DEBUG_STREAMS = 8;
export const MSG_DEBUG_OVERLAY = 18;
/** u8 paused: the panel holds the page's frame loop while 1. */
export const MSG_PAUSE = 19;
/** The host's display timing, once per presented frame: see DisplayMessage. Older hosts never send it. */
export const MSG_DISPLAY = 26;
/** Newest page frame copies a display message carries, so a page that missed one still has every copy time. */
export const DISPLAY_COPIES = 4;
export const MSG_PAGE_FRAME = 100;
export const MSG_SET_VIEW = 101;
export const MSG_SET_PROJECTION = 103;
export const PROTOCOL_VERSION = 2;
export const HEADER_BYTES = 16;
export const HAND_BYTES = 456;
export const NUM_KEYPOINTS = 21;

export type Vec3 = [number, number, number];

export interface Header {
  type: number;
  version: number;
  seq: number;
  hostTimeMs: number;
}

/** Eye positions in the panel frame (metres): origin at the panel centre, +X right, +Y up the panel, +Z toward the viewer. */
export interface EyesMessage extends Header {
  left: Vec3;
  right: Vec3;
  stale: boolean;
}

export interface WireHand {
  id: number;
  /** 0 left, 1 right, -1 unknown */
  handedness: number;
  grabbing: boolean;
  /** index, middle, ring, pinky */
  pinch: [boolean, boolean, boolean, boolean];
  /** 21 keypoints in the common hand landmark order, panel frame metres */
  keypoints: Vec3[];
  scores: number[];
  pinchPositions: Vec3[];
  grabPosition: Vec3;
  /** wrist, palm normal, palm right, palm forward */
  palm: [Vec3, Vec3, Vec3, Vec3];
}

/**
 * What the input provider fills in natively. Without a capability its fields are zero and the SDK
 * computes the gesture from the keypoints instead.
 */
export interface HandCapabilities {
  /** `pinch` and `pinchPositions` */
  pinch: boolean;
  /** `grabbing` and `grabPosition` */
  grab: boolean;
  /** `palm` */
  palm: boolean;
}

export const CAP_PINCH = 1;
export const CAP_GRAB = 2;
export const CAP_PALM = 4;
/** Version 1 hands predate capabilities: their only provider filled every field. */
export const ALL_CAPABILITIES: HandCapabilities = { pinch: true, grab: true, palm: true };

export function capabilitiesFromMask(mask: number): HandCapabilities {
  return { pinch: (mask & CAP_PINCH) !== 0, grab: (mask & CAP_GRAB) !== 0, palm: (mask & CAP_PALM) !== 0 };
}

export interface HandsMessage extends Header {
  /** host clock (QPC ms) when the newest device frame of this result arrived */
  captureTimeMs: number;
  trackingHz: number;
  capabilities: HandCapabilities;
  hands: WireHand[];
}

/** Input provider states (the same numbers in versions 1 and 2; version 1 named 2 and 3 after its tracker). */
export const HAND_STATE = ['starting', 'running', 'needs-setup', 'device-missing', 'failed'] as const;
export type HandState = (typeof HAND_STATE)[number];

export interface StatusMessage extends Header {
  state: HandState;
  trackingHz: number;
  text: string;
}

/** The host's current view: side by side in 3D, or mono in 2D. Sent at start and after every switch. */
export interface ViewMessage extends Header {
  /** true: the page is 2 x eye width, left eye in the left half, shown in 3D */
  stereo: boolean;
  /** the display has a switchable session: the view can be switched at run time (false on a mono display) */
  switchable: boolean;
  /** per-eye view size in CSS px */
  width: number;
  height: number;
  /** One eye's width the display's window shows, in page pixels; absent from hosts that do not say. Below `width` the host squeezes each eye. */
  shownWidth?: number;
}

/** The station runtime and the parameters it configured the app with (sent at start and after every configure). */
export interface PlatformInfo {
  /** platform provider, e.g. "station"; "" when the app runs standalone */
  name: string;
  /** configure parameters, as the station sends them (often all strings) */
  params: Record<string, unknown>;
}

export interface PlatformMessage extends Header, PlatformInfo {}

export interface ProjectionMessage extends Header {
  orthographic: boolean;
}

/** One debug image of the input provider (camera view): sent with --camera-view=on. */
export interface DebugImageMessage extends Header {
  stream: number;
  format: 'y8' | 'rgb8';
  /** e.g. "Camera 1 IR" */
  label: string;
  /** sent size, pixels */
  width: number;
  height: number;
  /** pixel space of `boxes` (the device's full image size) */
  fullWidth: number;
  fullHeight: number;
  /** detections: x, y, w, h, score */
  boxes: [number, number, number, number, number][];
  /** tightly packed rows, 1 (y8) or 3 (rgb8) bytes per pixel */
  pixels: Uint8Array;
}

export interface DebugOverlayMessage extends Header { visible: boolean }
/** What the host measured about its display, on the host clock. */
export interface DisplayMessage extends Header {
  /** median delay from a page frame's copy to the vblank that first showed it, ms; meaningful when `samples` > 0 */
  copyToVblankMs: number;
  /** copies the median covers */
  samples: number;
  /** the host starts each page frame itself; else the browser's own timer does */
  hostFrames: boolean;
  /** host times of the newest page frame copies, newest first */
  copyTimesMs: number[];
}
export interface PauseMessage extends Header { paused: boolean }

export type HostMessage = PauseMessage | DebugOverlayMessage | DisplayMessage | EyesMessage | HandsMessage | StatusMessage | ViewMessage | ProjectionMessage | DebugImageMessage | PlatformMessage;

function header(v: DataView): Header {
  return { type: v.getUint8(0), version: v.getUint8(1), seq: v.getUint32(4, true), hostTimeMs: v.getFloat64(8, true) };
}

function vec3(v: DataView, o: number): Vec3 {
  return [v.getFloat32(o, true), v.getFloat32(o + 4, true), v.getFloat32(o + 8, true)];
}

/** Decodes one channel message; returns null for unknown types or truncated data. */
export function decodeMessage(buffer: ArrayBuffer): HostMessage | null {
  if (buffer.byteLength < HEADER_BYTES) return null;
  const v = new DataView(buffer);
  const h = header(v);
  const p = HEADER_BYTES;
  if (h.type === MSG_DEBUG_OVERLAY) {
    if (buffer.byteLength !== p + 1 || v.getUint8(p) > 1) return null;
    return { ...h, visible: v.getUint8(p) === 1 };
  }
  if (h.type === MSG_PAUSE) {
    if (buffer.byteLength !== p + 1 || v.getUint8(p) > 1) return null;
    return { ...h, paused: v.getUint8(p) === 1 };
  }
  if (h.type === MSG_DISPLAY) {
    if (buffer.byteLength < p + 8 + DISPLAY_COPIES * 8) return null;
    const copies = Math.min(v.getUint8(p + 7), DISPLAY_COPIES);
    return { ...h, copyToVblankMs: v.getFloat32(p, true), samples: v.getUint16(p + 4, true), hostFrames: (v.getUint8(p + 6) & 1) === 1,
      copyTimesMs: Array.from({ length: copies }, (_, i) => v.getFloat64(p + 8 + i * 8, true)) };
  }
  if (h.type === MSG_EYES) {
    if (buffer.byteLength < p + 28) return null;
    return { ...h, left: vec3(v, p), right: vec3(v, p + 12), stale: v.getUint8(p + 24) === 1 };
  }
  if (h.type === MSG_HANDS) {
    if (buffer.byteLength < p + 16) return null;
    const count = v.getUint8(p + 12);
    if (buffer.byteLength < p + 16 + count * HAND_BYTES) return null;
    const hands: WireHand[] = [];
    for (let i = 0; i < count; i++) {
      const b = p + 16 + i * HAND_BYTES;
      const keypoints: Vec3[] = [];
      const scores: number[] = [];
      for (let k = 0; k < NUM_KEYPOINTS; k++) {
        keypoints.push(vec3(v, b + 12 + k * 16));
        scores.push(v.getFloat32(b + 12 + k * 16 + 12, true));
      }
      const pp = b + 12 + NUM_KEYPOINTS * 16;
      hands.push({
        id: v.getInt32(b, true),
        handedness: v.getInt8(b + 4),
        grabbing: (v.getUint8(b + 5) & 1) === 1,
        pinch: [v.getUint8(b + 6) === 1, v.getUint8(b + 7) === 1, v.getUint8(b + 8) === 1, v.getUint8(b + 9) === 1],
        keypoints,
        scores,
        pinchPositions: [vec3(v, pp), vec3(v, pp + 12), vec3(v, pp + 24), vec3(v, pp + 36)],
        grabPosition: vec3(v, pp + 48),
        palm: [vec3(v, pp + 60), vec3(v, pp + 72), vec3(v, pp + 84), vec3(v, pp + 96)],
      });
    }
    const capabilities = h.version >= 2 ? capabilitiesFromMask(v.getUint8(p + 13)) : { ...ALL_CAPABILITIES };
    return { ...h, captureTimeMs: v.getFloat64(p, true), trackingHz: v.getFloat32(p + 8, true), capabilities, hands };
  }
  if (h.type === MSG_VIEW) {
    if (buffer.byteLength < p + 6) return null;
    return { ...h, stereo: v.getUint8(p) === 1, switchable: v.getUint8(p + 1) === 1, width: v.getUint16(p + 2, true), height: v.getUint16(p + 4, true),
      ...(buffer.byteLength >= p + 8 && v.getUint16(p + 6, true) > 0 ? { shownWidth: v.getUint16(p + 6, true) } : {}) };
  }
  if (h.type === MSG_PROJECTION) {
    if (buffer.byteLength < p + 1 || v.getUint8(p) > 1) return null;
    return { ...h, orthographic: v.getUint8(p) === 1 };
  }
  if (h.type === MSG_STATUS) {
    if (buffer.byteLength < p + 10) return null;
    const len = v.getUint16(p + 8, true);
    const text = new TextDecoder().decode(new Uint8Array(buffer, p + 10, Math.min(len, buffer.byteLength - p - 10)));
    return { ...h, state: HAND_STATE[v.getUint8(p)] ?? 'failed', trackingHz: v.getFloat32(p + 4, true), text };
  }
  if (h.type === MSG_PLATFORM) {
    let j: unknown;
    try {
      j = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, p)));
    } catch {
      return null;
    }
    const o = (j ?? {}) as { name?: unknown; params?: unknown };
    const params = o.params && typeof o.params === 'object' && !Array.isArray(o.params) ? (o.params as Record<string, unknown>) : {};
    return { ...h, name: typeof o.name === 'string' ? o.name : '', params };
  }
  if (h.type >= MSG_DEBUG_IMAGE && h.type < MSG_DEBUG_IMAGE + DEBUG_STREAMS && h.version >= 2) {
    if (buffer.byteLength < p + 12) return null;
    const format = v.getUint8(p + 1) === 2 ? 'rgb8' : 'y8';
    const nBoxes = v.getUint8(p + 2), labelLen = v.getUint8(p + 3);
    const width = v.getUint16(p + 4, true), height = v.getUint16(p + 6, true);
    let o = p + 12;
    const pixelBytes = width * height * (format === 'rgb8' ? 3 : 1);
    if (buffer.byteLength < o + labelLen + nBoxes * 20 + pixelBytes) return null;
    const label = new TextDecoder().decode(new Uint8Array(buffer, o, labelLen));
    o += labelLen;
    const boxes: DebugImageMessage['boxes'] = [];
    for (let i = 0; i < nBoxes; i++, o += 20)
      boxes.push([v.getFloat32(o, true), v.getFloat32(o + 4, true), v.getFloat32(o + 8, true), v.getFloat32(o + 12, true), v.getFloat32(o + 16, true)]);
    return {
      ...h, stream: v.getUint8(p), format, label, width, height,
      fullWidth: v.getUint16(p + 8, true), fullHeight: v.getUint16(p + 10, true), boxes, pixels: new Uint8Array(buffer, o, pixelBytes),
    };
  }
  return null;
}

/** The page's own performance, reported to the host (shown in the control panel, not in the app). */
export interface PagePerformance {
  fps: number;
  /** median frame interval over the last second, ms */
  frameMs: number;
  /** median camera-to-page hand delivery over the last second, ms; null when no hands arrive */
  latencyMs: number | null;
  /** render resolution of one eye, pixels */
  eyeWidth: number;
  eyeHeight: number;
}

/** Page -> host: show the app in 3D (side by side, stereo on) or in 2D (mono). Payload: u8 stereo. */
export function encodeSetView(hostTimeMs: number, stereo: boolean): ArrayBuffer {
  const b = new ArrayBuffer(HEADER_BYTES + 1);
  const v = new DataView(b);
  v.setUint8(0, MSG_SET_VIEW);
  v.setUint8(1, PROTOCOL_VERSION);
  v.setFloat64(8, hostTimeMs, true);
  v.setUint8(HEADER_BYTES, stereo ? 1 : 0);
  return b;
}

/** Tool -> host: update the managed mono camera projection. Payload: u8 orthographic. */
export function encodeSetProjection(hostTimeMs: number, orthographic: boolean): ArrayBuffer {
  const b = new ArrayBuffer(HEADER_BYTES + 1);
  const v = new DataView(b);
  v.setUint8(0, MSG_SET_PROJECTION);
  v.setUint8(1, PROTOCOL_VERSION);
  v.setFloat64(8, hostTimeMs, true);
  v.setUint8(HEADER_BYTES, orthographic ? 1 : 0);
  return b;
}

/** Payload bytes of the page heartbeat. Hosts also accept the older 12-byte form (fps only). */
export const PAGE_FRAME_BYTES = 24;

/**
 * Page -> host heartbeat: lets the host report the page's performance and detect a hung page.
 * Payload: f64 pageTimeMs, f32 fps, f32 frameMs, f32 latencyMs (NaN = unknown), u16 eyeW, u16 eyeH.
 */
export function encodePageFrame(hostTimeMs: number, pageTimeMs: number, perf: PagePerformance): ArrayBuffer {
  const b = new ArrayBuffer(HEADER_BYTES + PAGE_FRAME_BYTES);
  const v = new DataView(b);
  const p = HEADER_BYTES;
  v.setUint8(0, MSG_PAGE_FRAME);
  v.setUint8(1, PROTOCOL_VERSION);
  v.setFloat64(8, hostTimeMs, true);
  v.setFloat64(p, pageTimeMs, true);
  v.setFloat32(p + 8, perf.fps, true);
  v.setFloat32(p + 12, perf.frameMs, true);
  v.setFloat32(p + 16, perf.latencyMs ?? Number.NaN, true);
  v.setUint16(p + 20, Math.max(0, Math.min(65535, Math.round(perf.eyeWidth))), true);
  v.setUint16(p + 22, Math.max(0, Math.min(65535, Math.round(perf.eyeHeight))), true);
  return b;
}

// ---------------------------------------------------------------------------------------------------------------
// Debug topics (host -> client MSG_DEBUG, client -> host MSG_DEBUG_CONTROL): a UTF-8 JSON object after the header.
// Publishers declare a topic and send values; watchers name the topics they show. See the debug-module change.

/** Host -> client: a declaration, data or the watched state (JSON). */
export const MSG_DEBUG = 9;
/** Client -> host: a declaration, data or this client's watch list (JSON). */
export const MSG_DEBUG_CONTROL = 106;
/** A debug payload (the JSON after the header) larger than this is rejected. */
export const DEBUG_MAX_PAYLOAD_BYTES = 16384;
/** The host keeps at most this many topics, and a watch list names at most this many. */
export const DEBUG_MAX_TOPICS = 64;
export const DEBUG_MAX_TOPIC_LENGTH = 64;
export const DEBUG_MAX_FIELDS = 32;
export const DEBUG_MAX_STRING_VALUE = 200;
export const DEBUG_KINDS = ['metrics', 'record', 'images'] as const;
export type DebugKind = (typeof DEBUG_KINDS)[number];

const TOPIC_RE = /^(?:(?:core|app)\.[a-z0-9][a-z0-9_-]*(?:\.[a-z0-9][a-z0-9_-]*)*|plugin\.[a-z0-9][a-z0-9_-]*\.[a-z0-9][a-z0-9_-]*(?:\.[a-z0-9][a-z0-9_-]*)*)$/;
const FIELD_KEY_RE = /^[a-zA-Z][a-zA-Z0-9_]{0,39}$/;

export interface DebugField {
  key: string;
  label?: string;
  unit?: string;
  /** thresholds: when good < warn, lower is better (e.g. ms); otherwise higher is better */
  good?: number;
  warn?: number;
  max?: number;
}

export interface DebugDeclaration {
  op: 'declare';
  topic: string;
  /** 1-80 characters */
  title: string;
  /** 1-40 characters */
  group: string;
  kind: DebugKind;
  /** 0-32 fields */
  fields: DebugField[];
}

/** A value: a finite number, a string (at most 200 characters) or null (unknown). */
export type DebugValue = number | string | null;

export interface DebugData {
  op: 'data';
  topic: string;
  /** the publisher's host-clock time, ms */
  t: number;
  values: Record<string, DebugValue>;
}

/** Host -> every client: the sorted union of all clients' watch lists. */
export interface DebugWatched {
  op: 'watched';
  topics: string[];
}

/** Client -> host: replaces this client's whole watch list. */
export interface DebugWatch {
  op: 'watch';
  topics: string[];
}

/** What the host sends (MSG_DEBUG). */
export type DebugMessage = DebugDeclaration | DebugData | DebugWatched;
/** What a client sends (MSG_DEBUG_CONTROL). */
export type DebugControl = DebugDeclaration | DebugData | DebugWatch;

/** A topic name a client may watch: core.*, app.* or plugin.<id>.*, at most 64 characters. */
export function validTopic(name: unknown): name is string {
  return typeof name === 'string' && name.length <= DEBUG_MAX_TOPIC_LENGTH && TOPIC_RE.test(name);
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function text(v: unknown, min: number, max: number): boolean {
  return typeof v === 'string' && v.length >= min && v.length <= max;
}

function optionalNumber(v: unknown): boolean {
  return v === undefined || (typeof v === 'number' && Number.isFinite(v));
}

function validField(f: unknown): f is DebugField {
  if (!isObject(f) || typeof f.key !== 'string' || !FIELD_KEY_RE.test(f.key)) return false;
  if (f.label !== undefined && typeof f.label !== 'string') return false;
  if (f.unit !== undefined && typeof f.unit !== 'string') return false;
  return optionalNumber(f.good) && optionalNumber(f.warn) && optionalNumber(f.max);
}

/** A declaration as the host accepts it (topic, kind, title, group and fields). */
export function validDeclaration(op: unknown): op is DebugDeclaration {
  if (!isObject(op) || op.op !== 'declare' || !validTopic(op.topic)) return false;
  if (!(DEBUG_KINDS as readonly unknown[]).includes(op.kind)) return false;
  if (!text(op.title, 1, 80) || !text(op.group, 1, 40)) return false;
  return Array.isArray(op.fields) && op.fields.length <= DEBUG_MAX_FIELDS && op.fields.every(validField);
}

/** A debug value: a finite number, a string of at most 200 characters, or null. */
export function validDebugValue(v: unknown): v is DebugValue {
  return v === null || (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length <= DEBUG_MAX_STRING_VALUE);
}

/** A data message: valid topic, numeric `t`, and values that are all valid debug values. */
export function validDebugData(op: unknown): op is DebugData {
  if (!isObject(op) || op.op !== 'data' || !validTopic(op.topic)) return false;
  if (typeof op.t !== 'number' || !Number.isFinite(op.t) || !isObject(op.values)) return false;
  return Object.values(op.values).every(validDebugValue);
}

function topicList(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((t) => typeof t === 'string');
}

function decodeDebugJson(buffer: ArrayBuffer, type: number): unknown {
  if (buffer.byteLength < HEADER_BYTES || buffer.byteLength - HEADER_BYTES > DEBUG_MAX_PAYLOAD_BYTES) return null;
  if (new DataView(buffer).getUint8(0) !== type) return null;
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(buffer, HEADER_BYTES)));
  } catch {
    return null;
  }
}

/**
 * Decodes a host debug message (MSG_DEBUG): a declaration, data or the watched state. Null for another type,
 * malformed JSON or shape, or a payload over 16384 bytes. Watched topics keep only valid names.
 */
export function decodeDebug(buffer: ArrayBuffer): DebugMessage | null {
  const j = decodeDebugJson(buffer, MSG_DEBUG);
  if (!isObject(j)) return null;
  if (j.op === 'declare') return validDeclaration(j) ? j : null;
  if (j.op === 'data') return validDebugData(j) ? j : null;
  if (j.op === 'watched' && topicList(j.topics)) return { op: 'watched', topics: j.topics.filter(validTopic) };
  return null;
}

/** Decodes a client debug control message (MSG_DEBUG_CONTROL); the host's view of what a client sent. */
export function decodeDebugControl(buffer: ArrayBuffer): DebugControl | null {
  const j = decodeDebugJson(buffer, MSG_DEBUG_CONTROL);
  if (!isObject(j)) return null;
  if (j.op === 'declare') return validDeclaration(j) ? j : null;
  if (j.op === 'data') return validDebugData(j) ? j : null;
  if (j.op === 'watch' && topicList(j.topics)) return { op: 'watch', topics: j.topics.filter(validTopic).slice(0, DEBUG_MAX_TOPICS) };
  return null;
}

/**
 * Client -> host debug control: 16-byte header + UTF-8 JSON. Encodes whatever it is given; check the payload against
 * DEBUG_MAX_PAYLOAD_BYTES (HostChannel.sendDebug does) since the host rejects a larger one.
 */
export function encodeDebugControl(hostTimeMs: number, op: DebugControl): ArrayBuffer {
  const json = new TextEncoder().encode(JSON.stringify(op));
  const b = new ArrayBuffer(HEADER_BYTES + json.byteLength);
  const v = new DataView(b);
  v.setUint8(0, MSG_DEBUG_CONTROL);
  v.setUint8(1, PROTOCOL_VERSION);
  v.setFloat64(8, hostTimeMs, true);
  new Uint8Array(b, HEADER_BYTES).set(json);
  return b;
}
