// The Hands page's own lines for the console's Logs (source Hands): what only this page knows, such as the viewer's
// mesh stream and the mesh layers' states. Session lifecycle, diagnostics and stop reasons are recorded by the panel
// itself. The same line twice in a row for one subject is sent once; a failed send is dropped (the console is advisory).
const last = new Map();

/** Sends one line. `subject` prefixes the text ("Mesh: …") and keys deduplication; `level` is 'info', 'warn' or 'err'. */
export function handsActivity(text, { subject = '', level = 'info' } = {}) {
  if (!text) return;
  const line = subject ? `${subject}: ${text}` : text;
  if (last.get(subject) === line) return;
  last.set(subject, line);
  void fetch('/api/activity', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ source: 'hands', level: level || 'info', text: line }) }).catch(() => {});
}
