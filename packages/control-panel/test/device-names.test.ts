// Intent (Voice Assistant's Microphone list): each microphone reads as the name in its first brackets, the part that tells
// microphones apart, and names that would read the same read whole. Pure: no DOM, server or IO.
import assert from 'node:assert/strict';
import test from 'node:test';
import { shortDeviceNames } from '../ui/shared/models/device-names.ts';

test('a microphone reads as the name in its first brackets, whole where that would not tell it apart', () => {
  const names = ['Microphone (Elgato Wave:3 MK.2) (0fd9:00ca)', 'Microphone Array (Intel® Smart Sound Technology for Digital Microphones)',
    'Headset Microphone (Oculus Virtual Audio Device)', 'Desk USB', 'Microphone (Realtek(R) Audio)', 'Realtek(R) Line In', 'Mic (unclosed'];
  assert.deepEqual(Object.values(shortDeviceNames(names)), ['Elgato Wave:3 MK.2', 'Intel® Smart Sound Technology for Digital Microphones',
    'Oculus Virtual Audio Device', 'Desk USB', 'Realtek(R) Audio', 'Realtek(R) Line In', 'Mic (unclosed']);
  assert.deepEqual(shortDeviceNames(['Microphone (USB Audio) (0d8c:0014)', 'Headset (USB Audio)', 'Line (Pro)']),
    { 'Microphone (USB Audio) (0d8c:0014)': 'Microphone (USB Audio) (0d8c:0014)', 'Headset (USB Audio)': 'Headset (USB Audio)', 'Line (Pro)': 'Pro' });
});
