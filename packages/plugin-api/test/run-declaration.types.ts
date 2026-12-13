// Strict no-emit conformance of the public Run declaration types (`tsc -p test/tsconfig.run-declaration.json`, part of
// this package's test script). Runtime tests cannot see erased types; each @ts-expect-error below must stay an error.
import type { PlatformRunDeclarationV1, RunConditionV1, RunParameterV1, RunDeclarationResult } from '../index.ts';
import { validateRunDeclaration, RUN_DECLARATION_VERSION } from '../browser.js';

export const fixture: PlatformRunDeclarationV1 = {
  version: RUN_DECLARATION_VERSION, platform: 'visor', presets: { kind: 'visor' },
  parameters: [
    { id: 'lowPower', label: 'Low power', control: 'switch', default: false },
    { id: 'quality', label: 'Quality', control: 'dropdown', options: [{ value: 'low', label: 'Low' }, { value: 'high', label: 'High' }], default: 'high',
      visibleWhen: { not: { equals: [{ param: 'lowPower' }, true] } } },
    { id: 'inputs', label: 'Input', control: 'multi-select', options: [{ value: 'hand', label: 'Hands' }], default: ['hand'], emptyLabel: 'No input' },
  ],
  capabilities: { debugOverlay: true },
  tabs: [{ feature: 'hands', visibleWhen: { includes: [{ param: 'inputs' }, 'hand'] } }],
};
const result: RunDeclarationResult = validateRunDeclaration(fixture);
if (result.ok) { const first: string = result.declaration.parameters[0].id; void first; } else { const problems: string[] = result.problems; void problems; }

// @ts-expect-error a switch's default is a boolean
export const badSwitch: RunParameterV1 = { id: 'a', label: 'A', control: 'switch', default: 'on' };
// @ts-expect-error only a switch has an off position to label
export const badOffLabel: RunParameterV1 = { id: 'a', label: 'A', control: 'dropdown', options: [], offLabel: 'Off' };
// @ts-expect-error a multi-select's default is a list
export const badMulti: RunParameterV1 = { id: 'a', label: 'A', control: 'multi-select', options: [], default: 'x' };
// @ts-expect-error controls are dropdown, multi-select or switch
export const badControl: RunParameterV1 = { id: 'a', label: 'A', control: 'slider' };
// @ts-expect-error conditions are data, never code
export const badCondition: RunConditionV1 = () => true;
// @ts-expect-error facts are core-registered
export const badFact: RunConditionV1 = { equals: [{ fact: 'gpu' }, true] };
// @ts-expect-error only version 1 exists
export const badVersion: PlatformRunDeclarationV1 = { ...fixture, version: 2 };
// @ts-expect-error feature tabs are core-registered
export const badTab: PlatformRunDeclarationV1 = { ...fixture, tabs: [{ feature: 'cameras' }] };
