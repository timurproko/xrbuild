import fs from 'node:fs';
import path from 'node:path';

const HEADSET_CHECK_RENDER = { renderScale: 2, antialias: 'on' };

export function headsetCheckSource(projects, directory, folder) {
  const root = fs.realpathSync(projects), source = fs.realpathSync(path.resolve(root, directory, 'index.html'));
  const relative = path.relative(root, source);
  if (relative.startsWith('..') || path.isAbsolute(relative) || path.basename(path.dirname(source)) !== folder || fs.statSync(source).nlink !== 1)
    throw new Error('The headset check’s disposable Vite index is not inside the new project.');
  return source;
}

export function debugRunValues(saved, platform, renderComparison, page) {
  if (platform !== 'headset') return saved;
  // The page marker survives both the Dev server and the package build; old normal launches keep their fallback.
  if (page) fs.appendFileSync(page, '<meta name="app-xr-test-mr" content="required">');
  return { ...saved, general: { ...saved.general, mode: 'mr' },
    ...(renderComparison ? {} : { render: { ...saved.render, ...HEADSET_CHECK_RENDER } }) };
}
