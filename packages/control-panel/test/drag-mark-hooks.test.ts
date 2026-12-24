import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { loadReact } from './helpers/react-markup.ts';

// XR2-373: a row reads only its own drag mark, so a drag that moves over other rows leaves them alone. The hooks are
// drawn through React with the marks published to the panel store, which is what the sidebar rows do.
type Entry = { Probe: () => unknown; publish(marks: object | null): void };

test('a row, a section and a tab each read only their own drag mark', async t => {
  const { Probe, publish } = await loadReact<Entry>(t, `
    import { createElement } from 'react';
    import { panelStore } from './state/panel-store.ts';
    import { useRowMark, useSectionDropInto, useTabDropTarget } from './features/apps/drag-marks.ts';
    export const publish = marks => panelStore.dragMarks.publish(marks);
    export const Probe = () => createElement('p', null,
      createElement('i', { id: 'a' }, useRowMark('a')), createElement('i', { id: 'b' }, useRowMark('b')),
      createElement('i', { id: 's1' }, String(useSectionDropInto(1))), createElement('i', { id: 's2' }, String(useSectionDropInto(2))),
      createElement('i', { id: 'archive' }, String(useTabDropTarget('archive'))), createElement('i', { id: 'projects' }, String(useTabDropTarget('projects'))));`);
  const read = () => Object.fromEntries([...renderToStaticMarkup(createElement(Probe as any)).matchAll(/<i id="([^"]+)">([^<]*)<\/i>/g)].map(match => [match[1], match[2]]));
  publish({ dragging: 'a', row: { id: 'b', position: 'after' }, section: 1, tab: 'archive' });
  assert.deepEqual(read(), { a: ' dragging', b: ' drop-after', s1: 'true', s2: 'false', archive: 'true', projects: 'false' });
  publish(null);
  assert.deepEqual(read(), { a: '', b: '', s1: 'false', s2: 'false', archive: 'false', projects: 'false' });
});
