// While a Rebuild or an Update rebuilds plugins, a plugin list the panel serves can lack the plugins being rebuilt. A
// dropdown whose chosen plugin item is missing from such a list keeps that choice, disabled, and reads Refreshing until a
// list read after the rebuild says whether the item is really gone. Pure: the page supplies its jobs.

interface RebuildJob { kind?: string; state?: string }

/** A Rebuild or an Update runs, one a person started or the panel's own background one. */
export const rebuildRunning = (jobs: Iterable<RebuildJob>): boolean =>
  [...jobs].some(job => (job.kind === 'host-rebuild' || job.kind === 'update') && job.state === 'running');

/**
 * Whether the plugin list shown may lack plugins only because a rebuild runs: one runs now, or the list shown was read
 * while one ran. `begin()` is called as a read starts; the function it returns, once that read's answer is shown.
 */
export function rebuildReads(running: () => boolean): { begin(): () => void; refreshing(): boolean } {
  let readInRebuild = false;
  return {
    begin() {
      const during = running();
      return () => { readInRebuild = during || running(); };
    },
    refreshing: () => running() || readInRebuild,
  };
}
