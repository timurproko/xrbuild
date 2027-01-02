import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentOptionsOffered, componentValuesOffered } from '@app/runtime/core';
import { offeredOptions, offeredValues } from '../ui/shared/models/component-options.ts';
import { kindsLibrary } from './component-parameter-kinds.fixture.ts';

// The App card keeps its own copy of the runtime's rule for a choice that follows a several-of: the two must agree.
test('the App card offers and keeps the same choices as the runtime', () => {
  const { parameters } = kindsLibrary;
  for (const values of [{}, { languages: 'en|ru|uk', spoken: 'uk' }, { languages: 'ru', spoken: 'uk' }, { languages: 'ru', spoken: 'ru' }, { languages: 'uk|en', spoken: 'auto' }]) {
    for (const name of ['spoken', 'languages', 'device']) assert.deepEqual(offeredOptions(parameters, name, values), componentOptionsOffered(parameters, name, values), `${name} at ${JSON.stringify(values)}`);
    assert.deepEqual(offeredValues(parameters, values), componentValuesOffered(parameters, values), JSON.stringify(values));
  }
  assert.deepEqual(offeredOptions(parameters, 'spoken', { languages: 'ru' }).map(o => o.value), ['auto', 'ru']);
  assert.equal(offeredValues(parameters, { languages: 'ru', spoken: 'uk' }).spoken, 'auto');
});
