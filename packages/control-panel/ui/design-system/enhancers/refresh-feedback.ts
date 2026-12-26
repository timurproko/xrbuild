export const REFRESH_FEEDBACK_MS = 600;

/** Hold only the clicked icon, not the result or other controls. Ignore repeat presses until the icon is ready. */
export function createRefreshFeedback(onLoading: (loading: boolean) => void) {
  let loading = false;
  return async (refresh: () => Promise<void>): Promise<void> => {
    if (loading) return;
    loading = true;
    onLoading(true);
    const minimum = new Promise<void>(resolve => setTimeout(resolve, REFRESH_FEEDBACK_MS));
    try { await refresh(); }
    finally {
      await minimum;
      loading = false;
      onLoading(false);
    }
  };
}
