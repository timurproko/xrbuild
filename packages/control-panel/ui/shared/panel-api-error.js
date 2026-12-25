const FIELD_LABELS = { display: 'Display', inputs: 'Input', input: 'Input', platform: 'Platform', handPreset: 'Hands preset', name: 'Name', description: 'Description', icon: 'Icon', iconColor: 'Icon colour', iconShape: 'Icon shape', target: 'Platform', fullscreen: 'Fullscreen' };

function fieldErrorSentence(fields) {
  const first = Array.isArray(fields) ? fields.find(f => f && typeof f.field === 'string' && typeof f.message === 'string') : null;
  if (!first) return null;
  const label = FIELD_LABELS[first.field] ?? FIELD_LABELS[first.field.split('.')[0]] ?? first.field;
  return first.message.startsWith(`${first.field} `) ? `${label} ${first.message.slice(first.field.length + 1)}` : `${label}: ${first.message}`;
}

export class ApiError extends Error {
  constructor(status, data) {
    super(fieldErrorSentence(data?.fields) ?? data?.error ?? `HTTP ${status}`);
    this.status = status;
    this.data = data;
  }
}
