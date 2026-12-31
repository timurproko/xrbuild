/** A moment as the panel writes it: a medium date and a short time, in the reader's own locale and time zone. */
export const dateTime = (ms: number) => new Date(ms).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
