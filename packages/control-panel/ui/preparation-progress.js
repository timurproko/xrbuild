// Shared preparation wording for the startup page and an explicit Restart waiting through snapshot provisioning.
export const PREPARING_TITLE = 'Preparing your workspace';
export function preparationMessage(state) {
  const files = Number(state?.files);
  return Number.isFinite(files) && files > 0 ? `${files.toLocaleString('en-US')} ${files === 1 ? 'file' : 'files'} copied.` : state?.step || 'Getting the panel ready.';
}
