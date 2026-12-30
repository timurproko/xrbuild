import { HttpError } from './http.ts';
import { parseRunReceipt, type RunSettingsReceipt } from './run-operation-snapshot.ts';

/** An action's body: its receipt and its own named options. The values it uses are never sent. */
export function actionBody<T extends object>(raw: unknown, options: readonly (keyof T & string)[]): T & { receipt: RunSettingsReceipt } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new HttpError(400, 'The request must be an object');
  const unknown = Object.keys(raw).find(key => key !== 'receipt' && !(options as readonly string[]).includes(key));
  if (unknown) throw new HttpError(400, `Unsupported field ${unknown.slice(0, 40)}; the app's saved Run settings are used`);
  return { ...raw as T, receipt: parseRunReceipt((raw as { receipt?: unknown }).receipt) };
}
