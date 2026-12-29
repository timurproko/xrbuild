/** What a refused service state holds: the refusal the page reports, whether only a restart ends it, and the open services' view. */
export interface Held<View> { problem: string | null; restart: boolean; view: View | null }

/**
 * The one owner of "the lists shown are not backed by loaded services". It exists from the moment the lists are taken off the
 * page until a verified view is shown again. `restart` is set when only a restart can end the refusal and stays set whatever
 * later scans report, because executed plugin code cannot be replaced in place. `view` holds the loaded lists, and with them
 * the open services they own, while those services are open: only that same view is put back, and a reload never builds new
 * services beside it. It is dropped when a swap closes those services, and a panel that never loaded any holds none.
 */
export class ServiceRecovery<View> {
  held: Held<View> | null = null;
  /** `loaded` gives the lists as shown now when they are backed by loaded services, otherwise null. */
  private readonly loaded: () => View | null;
  constructor(loaded: () => View | null) { this.loaded = loaded; }

  get problem(): string | null { return this.held?.problem ?? null; }
  get restart(): boolean { return !!this.held?.restart; }

  /** Records a refusal; a restart refusal, once recorded, is never replaced by one that a restart does not end. */
  refuse(problem: string, restart = false): string {
    if (!this.held) this.held = { problem, restart, view: this.loaded() };
    else if (!this.held.restart) { this.held.problem = problem; this.held.restart = restart; }
    return this.held.problem!;
  }
  /** The lists are about to be replaced; when this reload closes the services they own, no view of them survives. */
  hold(closing: boolean): void {
    this.held ??= { problem: null, restart: false, view: this.loaded() };
    if (closing) this.held.view = null;
  }
  clear(): void { this.held = null; }
  /** Puts the state to a refusal and its restart flag as given (fixtures); a view already held stays. */
  settle(problem: string | null, restart: boolean): void {
    this.held = problem === null && !restart ? null : { problem, restart, view: this.held?.view ?? null };
  }
}
