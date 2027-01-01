// Intent: every Debug Test question is answered with Yes or No. A third button, Other, exists only where a real outcome fits
// neither and the panel cannot read it, and the code states why (yesNoOther). Any other button fails this file, so a new
// question cannot bring back the old many-named answers (docs/pc-checks.md, "Answers").
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { checkChoices, isYes, yesNoOther, YES_NO } from './answers.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

test('a question offers Yes and No, and Other only with a stated reason', () => {
  assert.doesNotThrow(() => checkChoices('Is it on?', YES_NO));
  assert.doesNotThrow(() => checkChoices('Is it on?', yesNoOther('The status line can say a refusal that only the wearer can read.')));
  assert.throws(() => yesNoOther('short'), /fits neither Yes nor No/);
  for (const choices of [['Continue'], ['Yes', 'No', 'Could not tell'], ['Yes', 'Other'], ['No', 'Yes'], ['Yes', 'No', 'Other']]) {
    assert.throws(() => checkChoices('Is it on?', choices), /Yes|No|Other/, `${choices}`);
  }
  assert.equal(isYes('Yes'), true);
  assert.equal(isYes('No'), false);
});

test('no source file gives a question buttons other than Yes and No, except through yesNoOther', () => {
  const offenders = [];
  for (const file of fs.readdirSync(here).filter(name => name.endsWith('.mjs') && !name.endsWith('.test.mjs') && name !== 'answers.mjs')) {
    fs.readFileSync(path.join(here, file), 'utf8').split('\n').forEach((line, index) => {
      if (/^\s*\/\//.test(line) || !/\b(?:ask|asked|answer)\(|\bchoices\s*[:=]/.test(line)) return;
      for (const [, list] of line.matchAll(/(?:,\s*|choices\s*[:=]\s*)\[((?:'[^']*'|"[^"]*"|`[^`]*`)(?:\s*,\s*(?:'[^']*'|"[^"]*"|`[^`]*`))*)\]/g)) {
        const words = list.split(/\s*,\s*/).map(word => word.slice(1, -1));
        if (!(words.length === 2 && words[0] === 'Yes' && words[1] === 'No')) offenders.push(`${file}:${index + 1}: [${words.join(', ')}]`);
      }
    });
  }
  assert.deepEqual(offenders, []);
});
