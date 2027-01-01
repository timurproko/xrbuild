import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { demand, INPUT_LIMITS } from './input-format.mjs';
export async function ordinaryDirectory(dir, create = false) {
  const absolute = path.resolve(dir); let at = path.parse(absolute).root;
  for (const part of absolute.slice(at.length).split(path.sep).filter(Boolean)) {
    at = path.join(at, part);
    if (create) await fs.mkdir(at).catch(e => { if (e.code !== 'EEXIST') throw e; });
    const s = await fs.lstat(at); demand(s.isDirectory() && !s.isSymbolicLink(), 'Storage requires ordinary directories');
  }
  return absolute;
}
export async function regular(file, max = INPUT_LIMITS.bytes) {
  await ordinaryDirectory(path.dirname(file)); const s = await fs.lstat(file);
  demand(s.isFile() && !s.isSymbolicLink() && s.nlink === 1 && s.size <= max, 'Storage requires bounded single-link regular files'); return s;
}
export function same(a, b) { return ['dev','ino','size','mtimeMs','ctimeMs','nlink'].every(k => a[k] === b[k]); }
export function parseJSON(bytes) {
  let text, result;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); result = JSON.parse(text); }
  catch { throw new Error('Malformed recording JSON'); }
  // JSON.parse alone accepts duplicate keys. The text is already syntax-checked, so a plain scan for strings and brackets
  // finds each key (a string followed by a colon) without a regular expression pass over every token.
  const stack = [], length = text.length; let depth = 0;
  for (let i = 0; i < length; i++) {
    const c = text.charCodeAt(i);
    if (c === 34) {
      let end = text.indexOf('"', i + 1);
      for (;;) { let slashes = 0; while (text.charCodeAt(end - 1 - slashes) === 92) slashes++; if (slashes % 2 === 0) break; end = text.indexOf('"', end + 1); }
      let next = end + 1; for (let d = text.charCodeAt(next); d === 32 || d === 10 || d === 13 || d === 9; d = text.charCodeAt(++next));
      if (text.charCodeAt(next) === 58) {
        const raw = text.slice(i + 1, end), key = raw.includes('\\') ? JSON.parse(text.slice(i, end + 1)) : raw, keys = stack.at(-1);
        demand(keys && !keys.has(key) && key !== '__proto__' && key !== 'constructor' && key !== 'prototype', 'Duplicate or unsafe JSON key'); keys.add(key);
      }
      i = end;
    } else if (c === 123 || c === 91) { demand(++depth <= INPUT_LIMITS.depth, 'JSON nesting exceeds bound'); stack.push(c === 123 ? new Set() : null); }
    else if (c === 125 || c === 93) { stack.pop(); depth--; }
  }
  return result;
}
/**
 * A forward JSON reader over a file in 64 KB blocks. With `hash`, every byte it reads is fed to it once and in order,
 * so a caller that walks the whole file also gets its digest with no second read; that needs a cursor that only moves forward.
 */
export class JSONCursor {
  constructor(handle, at = 0, end = Infinity, { hash = null } = {}) { this.handle = handle; this.at = at; this.end = end; this.base = -1; this.bytes = Buffer.alloc(0); this.hash = hash; this.hashed = at; }
  /** Hands the cursor the first block it would read itself, already read by the caller, so no byte is read twice. */
  prime(block) { this.base = 0; this.bytes = block; if (this.hash) { this.hash.update(block); this.hashed = block.length; } }
  async fill() {
    if (this.at >= this.end) return;
    if (this.at < this.base || this.at >= this.base + this.bytes.length) {
      const b = Buffer.allocUnsafe(Math.min(65536, this.end - this.at)); const { bytesRead } = await this.handle.read(b, 0, b.length, this.at); this.base = this.at; this.bytes = b.subarray(0, bytesRead);
      if (this.hash) { demand(this.base === this.hashed, 'Recording changed during hash'); this.hash.update(this.bytes); this.hashed += bytesRead; }
    }
  }
  async peek() { await this.fill(); return this.at >= this.end ? undefined : this.bytes[this.at - this.base]; }
  async space() {
    for (;;) {
      await this.fill(); if (this.at >= this.end || !this.bytes.length) return;
      const bytes = this.bytes; let i = this.at - this.base;
      while (i < bytes.length) { const c = bytes[i]; if (c !== 32 && c !== 10 && c !== 13 && c !== 9) break; i++; }
      this.at = this.base + i; if (i < bytes.length) return;
    }
  }
  async take(char) { await this.space(); demand(await this.peek() === char.charCodeAt(0), 'Malformed recording JSON'); this.at++; }
  async value(max = INPUT_LIMITS.eventBytes) {
    await this.space(); const start = this.at; let nesting = 0, string = false, escape = false, first = true, container = false, done = false; const chunks = [];
    for (;;) {
      await this.fill(); const offset = this.at - this.base; let i = offset;
      for (; i < this.bytes.length && this.base + i < this.end; i++) {
        const c = this.bytes[i];
        if (first) { container = c === 123 || c === 91; first = false; }
        if (string) { if (escape) escape = false; else if (c === 92) escape = true; else if (c === 34) { string = false; if (!container) { i++; done = true; break; } } }
        else if (c === 34) string = true;
        else if (c === 123 || c === 91) { demand(++nesting <= INPUT_LIMITS.depth, 'JSON nesting exceeds bound'); }
        else if (c === 125 || c === 93) { if (!container) { done = true; break; } if (--nesting === 0) { i++; done = true; break; } }
        else if (!container && (c === 9 || c === 10 || c === 13 || c === 32 || c === 44)) { done = true; break; }
      }
      if (i > offset) chunks.push(this.bytes.subarray(offset, i)); this.at = this.base + i;
      demand(this.at - start <= max, 'JSON value exceeds bound');
      if (done || this.at >= this.end) break;
      demand(this.bytes.length > 0, 'Truncated recording JSON');
    }
    demand(this.at > start, 'Missing JSON value'); return { value: parseJSON(Buffer.concat(chunks)), start, end: this.at };
  }
  async object(visit) {
    await this.take('{'); const seen = new Set(); await this.space(); if (await this.peek() === 125) { this.at++; return; }
    for (;;) { const { value: key } = await this.value(1024); demand(typeof key === 'string' && !seen.has(key), 'Duplicate JSON field'); seen.add(key); await this.take(':'); await visit(key); await this.space(); const c = await this.peek(); this.at++; if (c === 125) break; demand(c === 44, 'Malformed JSON object'); }
  }
  async array(visit) {
    await this.take('['); await this.space(); if (await this.peek() === 93) { this.at++; return; }
    for (;;) { await visit(); await this.space(); const c = await this.peek(); this.at++; if (c === 93) break; demand(c === 44, 'Malformed JSON array'); }
  }
}
export async function hashHandle(handle, size) {
  const hash = createHash('sha256'), b = Buffer.alloc(65536);
  for (let at = 0; at < size;) { const { bytesRead } = await handle.read(b, 0, Math.min(b.length, size - at), at); demand(bytesRead > 0, 'Recording changed during hash'); hash.update(b.subarray(0, bytesRead)); at += bytesRead; } return hash.digest('hex');
}
/** Writes all of `bytes`, at `position` in the file when given, else where the handle stands, retrying short writes. */
export async function writeAll(handle, bytes, position = null) { let at = 0; while (at < bytes.length) { const r = await handle.write(bytes, at, bytes.length - at, position === null ? null : position + at); demand(r.bytesWritten > 0, 'Short storage write'); at += r.bytesWritten; } }
