// Lightweight test-only entry for independent (embedded) test code: the one repository temporary-directory helper,
// without loading the heavier testing facade.
export { temporaryDirectory, temporaryDirectorySync, onTeardown } from '@xr-build/test-runner/temp';
