/** How long a job or test ran: seconds under a minute, then minutes and seconds. */
export const duration = (ms: number) => (ms < 60000 ? `${(ms / 1000).toFixed(0)} s` : `${Math.floor(ms / 60000)} min ${Math.round((ms % 60000) / 1000)} s`);
