// The run a Debug test's code works for: the engine runs each check inside `execution`, with the panel's CheckIO as its store,
// so a module the check calls reaches the test window without the engine passing it along.
import { AsyncLocalStorage } from 'node:async_hooks';

export const execution = new AsyncLocalStorage();
/** The running check's CheckIO, or an empty one outside a run. */
export const context = () => execution.getStore() ?? {};
