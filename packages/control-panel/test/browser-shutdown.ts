import type { ChildProcess } from 'node:child_process';
import { endTestBrowser } from '@xr-build/test-runner/browser';

interface LaunchedBrowser {
  /** Its own profile: a browser that does not exit by itself also has every process still using this profile ended. */
  profile: string;
  /** Closes what the test held open to the browser, once it has exited. */
  release(): void;
  removeProfile(): Promise<void>;
}

// A browser is ended after its test returns, so the next test starts at once; the file waits for every ending at its end.
export class BrowserShutdowns {
  #unended = new Set<(force: boolean) => void>();
  #ending = new Map<Promise<void>, () => void>();

  /**
   * Registers a browser as it starts and returns the function its test calls to end it, which resolves once it has ended.
   * `closed` settles once no process holds the browser's diagnostic pipe any longer, which a Chrome helper can keep after
   * the browser process exits.
   */
  launched(child: ChildProcess, closed: Promise<void>, browser: LaunchedBrowser): () => Promise<void> | undefined {
    let started = false, abandoned = false;
    const end = (force: boolean) => {
      if (started) return undefined;
      started = true;
      this.#unended.delete(end);
      const removal = (async () => {
        try { await endTestBrowser(child, { profile: browser.profile, ...(force ? { graceMs: 0 } : {}) }); }
        finally { browser.release(); }
        await closed;
        if (!abandoned) await browser.removeProfile();
      })();
      this.#ending.set(removal, () => {
        abandoned = true;
        child.stderr?.destroy();
        child.unref();
      });
      // Keep a failed ending until the file reports it, even if it failed before the final test finished.
      void removal.then(() => this.#ending.delete(removal), () => undefined);
      return removal;
    };
    this.#unended.add(end);
    return () => end(false);
  }

  async drain(limitMs: number): Promise<void> {
    // A test stopped at its time limit never reached its own ending, and its browser was never asked to close.
    for (const end of [...this.#unended]) end(true);
    if (!this.#ending.size) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        const count = this.#ending.size;
        for (const release of this.#ending.values()) release();
        this.#ending.clear();
        reject(new Error(`${count} ended browser(s) still held their profile after ${limitMs / 1000} s`));
      }, limitMs);
    });
    try {
      const results = await Promise.race([Promise.allSettled(this.#ending.keys()), deadline]);
      const failures = results.flatMap(result => result.status === 'rejected' ? [result.reason] : []);
      if (failures.length) throw new AggregateError(failures, 'Could not end browsers or remove their profiles');
    } finally { clearTimeout(timer); }
  }
}
