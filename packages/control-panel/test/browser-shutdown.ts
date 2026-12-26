import type { ChildProcess } from 'node:child_process';

// A Chrome helper can outlive the browser process while still owning its inherited diagnostic pipe.
export class BrowserShutdowns {
  #ending = new Map<Promise<void>, () => void>();

  track(child: ChildProcess, closed: Promise<void>, removeProfile: () => Promise<void>): void {
    let abandoned = false;
    const removal = closed.then(() => abandoned ? undefined : removeProfile());
    this.#ending.set(removal, () => {
      abandoned = true;
      child.stderr?.destroy();
      child.unref();
    });
    // Keep a failed removal until the file reports it, even if it failed before the final test finished.
    void removal.then(() => this.#ending.delete(removal), () => undefined);
  }

  async drain(limitMs: number): Promise<void> {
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
      if (failures.length) throw new AggregateError(failures, 'Could not remove browser profiles');
    } finally { clearTimeout(timer); }
  }
}
