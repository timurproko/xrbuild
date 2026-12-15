// Where Rebuild keeps an app's own edits to a core copy it replaced: `<copy>.backup-YYYYMMDD-HHMMSS` beside the copy
// (`runtime.backup-20261214-153000`, `libraries/app-ui-components.backup-…`). These folders are the person's to keep or
// delete; builds, installs, Copy, Duplicate and packages leave them out.

/** Whether a file or folder name is a core-copy backup Rebuild made. */
export const isCoreCopyBackup = (name: string): boolean => /\.backup-\d{8}-\d{6}(?:-\d+)?$/i.test(name);

/** The backup name's time stamp, local time: YYYYMMDD-HHMMSS. */
export function backupStamp(at = new Date()): string {
  const two = (value: number) => String(value).padStart(2, '0');
  return `${at.getFullYear()}${two(at.getMonth() + 1)}${two(at.getDate())}-${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}`;
}
