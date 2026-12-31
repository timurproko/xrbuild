// Test Chrome's launch rule and its web font answering, for test code outside this package that starts its own browser.
// Neither reaches the heavier testing facade (./testing), so a plugin's lightweight fixture can load them alone.
export { browserArguments } from '../test/browser-launch.ts';
export { serveWebFonts } from '../test/web-fonts.ts';
