import type { RawProducer } from '../src/raw-hand-publications.ts';
/** Synthetic wire evidence only: no acquisition or physical tracker. */
export function rawPacket(producer: Pick<RawProducer, 'bootstrap'>, sequence: number, capture = 100, extras: Record<string, unknown> = {}, native = Buffer.alloc(0)) {
  const { wire = sequence, ...meta } = extras;
  const m = Buffer.from(JSON.stringify({ version: 1, kind: 'publication', source: 0, sequence, captureTimeMs: capture, publishTimeMs: Math.max(capture, 101), frameSize: 32, count: native.length / 456, capabilities: 0, trackingHz: 60, ...meta }));
  const out = Buffer.alloc(84 + m.length + native.length); out[0] = 24; out[1] = 1; out.writeUInt32LE(Number(wire), 4); out.writeDoubleLE(101, 8); out.write(producer.bootstrap.epoch, 16, 'ascii'); out.writeUInt32LE(m.length, 80); out.set(m, 84); out.set(native, 84 + m.length); return out;
}
