// Lightweight fixtures do not load VM-based component compilation until requested.
import React from 'react';
export * from './fixture.ts';
export { React as componentReact };
export async function componentApp(root: string, options: object = {}) {
  return (await import('./component-app.fixture.mjs')).componentApp(root, options);
}
