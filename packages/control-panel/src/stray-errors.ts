import { log } from './env.ts';
import { outsideTargetAccess } from './target-access.ts';

function described(value: unknown): string {
  return value instanceof Error ? value.stack ?? `${value.name}: ${value.message}` : String(value);
}

/**
 * Keeps a panel process serving after an error that nothing awaited or caught, such as a throw in a plugin's timer
 * callback or a rejected promise a plugin dropped, and records it with its stack in the panel log. Node would otherwise
 * end the process, and with it the open page's session and every running job.
 */
export function keepServingAfterStrayErrors(processName: string, target: NodeJS.Process = process): void {
  // A closed console must not end the panel either, and reporting the console's own write failure through the console
  // would repeat forever.
  for (const stream of [target.stdout, target.stderr]) stream.on('error', () => {});
  // A stray error from a package target's callback still carries that target's file boundary, which would refuse the
  // panel log and fail the build for the panel's own write.
  const record = (message: string) => outsideTargetAccess(() => log(`[panel] The ${processName} kept running after ${message}`));
  target.on('uncaughtException', error => record(`an unexpected error: ${described(error)}`));
  target.on('unhandledRejection', reason => record(`an unhandled rejection: ${described(reason)}`));
}
