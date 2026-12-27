import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pluginIconKind } from '../ui/features/plugins/plugin-icon-kind.ts';

test('hand-mesh and declared hand input share Hands, while authored art wins', () => {
  for (const plugin of [{ type:'hand mesh', title:'MANO' }, { type:'hand mesh', title:'SOMA' }, { type:'input', providesHands:true, title:'Sample hands' }]) {
    assert.equal(pluginIconKind({ ...plugin, enabled:false }), 'hands');
    assert.equal(pluginIconKind({ ...plugin, icon:'/own.svg' }), null);
    assert.equal(pluginIconKind({ ...plugin, glyph:'★' }), null);
  }
  assert.equal(pluginIconKind({ type:'input', title:'Hand tracker' }), 'puzzle', 'no display-name guessing');
});
