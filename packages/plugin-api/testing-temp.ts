// Lightweight test-only entry for independent (embedded) test code: the one repository temporary-directory helper,
// and the ending of the browsers tests start, without loading the heavier testing facade.
export { temporaryDirectory, temporaryDirectorySync, onTeardown } from '@xr-build/test-runner/temp';
export { endTestBrowser } from '@xr-build/test-runner/browser';
// Test Chrome's launch rule and web font answering, shared with the panel's own browser tests.
export { browserArguments, serveWebFonts } from '@xr-build/control-panel/browser-testing';
