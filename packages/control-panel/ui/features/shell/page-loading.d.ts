export interface PageLoading {
  readonly updateRestart: boolean;
  /** Shows the loading card while `work` runs, once it has taken longer than the delay. */
  track<T>(work: () => T | Promise<T>): Promise<T>;
  /** After an Update, shows the content drawn from last known values while Restarting stays up. */
  showKnown(): void;
  finish(updateContent?: Promise<unknown>): Promise<void>;
  dispose(): void;
}

/** The Loading card a page shows while it draws, hidden until shown. */
export function loadingCard(doc?: Document): HTMLDivElement;

/** The page's loading card, or null on a page without page content. */
export const pageLoading: PageLoading | null;
