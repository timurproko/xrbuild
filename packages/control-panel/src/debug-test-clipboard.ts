import { execFile } from 'node:child_process';
import type { IncomingMessage } from 'node:http';
import { promisify } from 'node:util';
import { HttpError } from './http.ts';

const exec = promisify(execFile);
const setFileDrop = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
if (-not (Test-Path -LiteralPath $env:XRB_CLIPBOARD_FILE -PathType Leaf)) { throw 'The saved file is no longer available.' }
$files = New-Object System.Collections.Specialized.StringCollection
[void]$files.Add($env:XRB_CLIPBOARD_FILE)
$data = New-Object System.Windows.Forms.DataObject
$data.SetFileDropList($files)
$data.SetData('Preferred DropEffect', [IO.MemoryStream]::new([byte[]](1,0,0,0)))
[System.Windows.Forms.Clipboard]::SetDataObject($data, $true, 8, 40)
`;

export function requireFileCopyHost(req: IncomingMessage, port: number) {
  const host = req.headers.host?.toLowerCase();
  if (!['127.0.0.1', '::ffff:127.0.0.1', '::1'].includes(req.socket.remoteAddress ?? '') ||
      host !== `127.0.0.1:${port}` && host !== `localhost:${port}` || req.headers.origin !== `http://${host}` ||
      req.headers.forwarded || Object.keys(req.headers).some(header => header.startsWith('x-forwarded-'))) {
    throw new HttpError(409, 'Copy file is available only on the computer running the panel.');
  }
  if (process.platform !== 'win32') throw new HttpError(409, 'Copy file is available only on Windows.');
}

let lastCopy: Promise<void> = Promise.resolve();
export function copyWindowsFile(file: string) {
  // The shell operation outlives the initiating fetch if its tab closes; finish writes in order.
  const copy = lastCopy.then(async () => {
    try {
      await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-Command', setFileDrop], {
        env: { ...process.env, XRB_CLIPBOARD_FILE: file }, windowsHide: true, timeout: 8000,
      });
    } catch {
      throw new HttpError(503, 'Could not copy the file to the Windows clipboard.');
    }
  });
  lastCopy = copy.catch(() => undefined);
  return copy;
}
