import { validateRunDeclaration, type CheckedRunDeclarationV1, type RunDeclarationAdmission } from './run-declaration.js';
import type { PlatformSlotMapping } from './platform-order.ts';
import type { RunRegistryEntry } from './run-model.ts';

// Surface identities are declaration data, not renderer branches. Run-parameter declarations extend this catalog.
export const PLATFORM_SLOT_MAPPING: PlatformSlotMapping = Object.freeze({
  desktop: Object.freeze({ run: 'host:', build: 'host:', publish: 'host:' }),
  alt: Object.freeze({ run: 'webxr:', build: 'host:station', publish: 'webxr:' }),
  headset: Object.freeze({ run: 'webxr:headset', build: 'webxr:headset', publish: 'webxr:headset' }),
});

export interface TargetCapabilities { debugOverlay?: boolean }

/**
 * What a platform supports, declared as data: the settings show a feature's section only where the selected platform
 * declares it. A platform's packager may declare `capabilities` itself; one that declares nothing has those of its build
 * target. The host target runs the app in app-host with the selected modules, so its in-app Debug overlay takes effect
 * there (Desktop, and native platforms such as Station); WebXR (Browser, Headset) has no host debug channel.
 */
export const TARGET_CAPABILITIES: Readonly<{ host: Readonly<TargetCapabilities>; webxr: Readonly<TargetCapabilities> }> = Object.freeze({
  host: Object.freeze({ debugOverlay: true }),
  webxr: Object.freeze({}),
});
/** The capabilities of the manifest's platform: its packager's declaration (served as `platformCapabilities`), else its target's. */
export function platformCapabilities(manifest: { target?: string; platform?: string } | null | undefined, plugins: { platformCapabilities?: Record<string, TargetCapabilities> } | null = {}): TargetCapabilities {
  const target = manifest?.target === 'webxr' ? 'webxr' : 'host', name = manifest?.platform ?? '';
  const declared = name ? plugins?.platformCapabilities?.[name] : undefined;
  return declared ?? TARGET_CAPABILITIES[target];
}

// Built-in Run declarations: Desktop (the host) and Browser (the local WebXR preview). They use the public version-one
// shape; their bindings are the reviewed compatibility forms that keep today's manifests, preferences and preset records.
const STOPPED = 'Stop the app to change its Run values.';
const RUNNING = { equals: [{ fact: 'running' }, true] }, BUSY = { equals: [{ fact: 'busy' }, true] };
const notWhile = [{ when: { any: [RUNNING, BUSY] }, reason: STOPPED }];
// Display and Input are saved settings: locked while this app runs, worded as every saved setting's lock.
const lockedWhileRunning = [{ when: RUNNING, reason: 'Stop the app to change this' }];
// A display provider's choice (an external, e.g. 3D, display) while that provider is enabled; a disabled one runs as the desktop.
const EXTERNAL = { all: [{ equals: [{ fact: 'externalDisplay' }, true] }, { not: { equals: [{ fact: 'displayUnavailable' }, true] } }] };
const INPUTS = Object.freeze({
  id: 'inputs', label: 'Input', control: 'multi-select', default: ['mouse', 'keyboard'], disabledWhen: lockedWhileRunning,
  // Hands is offered only where it runs; a saved Hands choice elsewhere stays saved for a platform that runs it.
  options: [{ value: 'mouse', label: 'Mouse' }, { value: 'keyboard', label: 'Keyboard' }, { value: 'hand', label: 'Hands', availableWhen: { equals: [{ fact: 'handsAvailable' }, true] } }],
  binding: { projection: 'inputs' }, record: { path: 'inputs' },
});
const PERSPECTIVE = Object.freeze({
  id: 'flat', label: 'Camera', inverted: true, onLabel: '2D', offLabel: '3D', control: 'switch', defaultSource: 'runDefaults', live: true,
  tooltip: 'Camera projection is perspective when on and orthographic (flat) when off.',
  binding: { preference: 'flat' }, record: { path: 'flat' },
});
const DEV = Object.freeze({ id: 'dev', label: 'Dev server', control: 'switch', defaultSource: 'runDefaults', tooltip: 'Run from source with live reload instead of the last build.',
  // Shown where the app can run from source; while it runs, it shows how the run started.
  preset: false, summary: false, placement: 'platform-row', live: true, visibleWhen: { equals: [{ fact: 'devAvailable' }, true] }, disabledWhen: notWhile, binding: { preference: 'dev' } });
// The app's own settings (its cursor, its Debug overlay) are not a test project's.
const APP = { not: { equals: [{ fact: 'testProject' }, true] } };
const TABS = [
  { feature: 'mouse', visibleWhen: { all: [{ includes: [{ param: 'inputs' }, 'mouse'] }, { not: { equals: [{ fact: 'buildsForHeadset' }, true] } }, APP] } },
  // Hands settings belong to an app that takes hand input, where the platform can run its preset's hands.
  { feature: 'hands', visibleWhen: { all: [{ includes: [{ param: 'inputs' }, 'hand'] }, { equals: [{ fact: 'handsRun' }, true] }] } },
  { feature: 'debug', visibleWhen: { all: [{ equals: [{ capability: 'debugOverlay' }, true] }, { equals: [{ fact: 'debugAvailable' }, true] }, APP] } },
];
/** What the built-in declarations may bind beyond a plugin's own namespace. */
export const BUILTIN_RUN_ADMISSION: Readonly<RunDeclarationAdmission> = Object.freeze({ paths: ['display', 'inputs', 'input', 'plugins.desktop'], preferences: ['fullscreen', 'flat', 'dev'], projections: ['display-monitor', 'monitor', 'inputs'], legacyRecords: true } satisfies RunDeclarationAdmission);

const DESKTOP_RUN = {
  version: 1, platform: 'desktop', presets: { kind: 'desktop', legacy: { fallback: true } }, capabilities: { debugOverlay: true },
  parameters: [
    { id: 'display', label: 'Output', control: 'dropdown', optionSource: 'displays', default: 'desktop:0', disabledWhen: lockedWhileRunning, binding: { projection: 'display-monitor' }, record: { projection: 'display-monitor' } },
    INPUTS,
    { id: 'fullscreen', label: 'Fullscreen', control: 'switch', defaultSource: 'runDefaults', tooltip: 'Run borderless on the selected display.',
      forced: { when: EXTERNAL, value: true, reason: '3D displays always run fullscreen.' },
      disabledWhen: notWhile, binding: { preference: 'fullscreen', manifestDefault: 'plugins.desktop.fullscreen' }, record: { path: 'fullscreen' } },
    { ...PERSPECTIVE,
      disabledWhen: [{ when: { any: [{ all: [RUNNING, { not: { equals: [{ fact: 'viewSwitchable' }, true] } }] }, { all: [{ not: RUNNING }, BUSY] }] }, reason: 'The view can change only while the app runs and can switch.' }] },
    DEV,
    { id: 'frameGovernor', label: 'Sync render with tracking', control: 'switch', default: true, live: true, summary: false, placement: 'render', tooltip: 'Lower the page frame rate while camera tracking falls behind, so tracking stays steady.',
      disabledWhen: [{ when: { all: [{ any: [RUNNING, BUSY] }, { not: { equals: [{ fact: 'governorSwitchable' }, true] } }] },
        reason: 'Sync render with tracking is unavailable until the desktop host is ready.' }],
      binding: { path: 'plugins.desktop.frameGovernor' }, record: { path: 'frameGovernor' } },
  ],
  // Main is Desktop's alone: Station packages read these values too, Browser and Headset never reach a package's data folder.
  tabs: [{ feature: 'main', visibleWhen: { all: [APP, { not: { equals: [{ fact: 'buildsForHeadset' }, true] } }] } }, ...TABS],
};
const BROWSER_RUN = {
  version: 1, platform: 'browser', presets: { kind: 'browser', legacy: { match: { platform: 'browser' }, constants: { platform: 'browser', display: 'desktop' } } }, capabilities: {},
  parameters: [
    { id: 'display', label: 'Output', control: 'dropdown', optionSource: 'monitors', default: 'desktop:0', disabledWhen: lockedWhileRunning, binding: { projection: 'monitor' }, record: { projection: 'monitor' } },
    INPUTS,
    { id: 'fullscreen', label: 'Fullscreen', control: 'switch', defaultSource: 'runDefaults', tooltip: 'Open the browser preview in fullscreen on the selected display.',
      disabledWhen: notWhile, binding: { preference: 'fullscreen', manifestDefault: 'plugins.desktop.fullscreen' }, record: { path: 'fullscreen' } },
    { ...PERSPECTIVE,
      disabledWhen: [{ when: { all: [RUNNING, { not: { equals: [{ fact: 'runReady' }, true] } }] }, reason: 'The view can change only while the app runs.' }] },
    DEV,
  ],
  tabs: TABS,
};
const checked = (value: { platform: string }): Readonly<CheckedRunDeclarationV1> => {
  const result = validateRunDeclaration(value, { admitted: BUILTIN_RUN_ADMISSION });
  if (!result.ok) throw new Error(`Built-in Run declaration ${value.platform} is invalid: ${result.problems.join('; ')}`);
  return result.declaration;
};
/** The built-in Run declarations, checked like any plugin's; keyed by platform name. */
export const BUILTIN_RUN_DECLARATIONS: Readonly<{ desktop: Readonly<CheckedRunDeclarationV1>; browser: Readonly<CheckedRunDeclarationV1> }> = Object.freeze({ desktop: checked(DESKTOP_RUN), browser: checked(BROWSER_RUN) });

/**
 * The built-in registry entries with their owner identities, shared by the server's registry (src/run-declarations.ts)
 * and the panel's, so both resolve the same owners. Desktop's values package host builds; Browser's run the local
 * preview only and never change a package.
 */
export const BUILTIN_RUN_ENTRIES: readonly Readonly<RunRegistryEntry>[] = Object.freeze([
  Object.freeze({ declaration: BUILTIN_RUN_DECLARATIONS.desktop, runPlatform: 'core:desktop', ownerKey: 'desktop', builds: Object.freeze({ target: 'host' }) }),
  Object.freeze({ declaration: BUILTIN_RUN_DECLARATIONS.browser, runPlatform: 'core:browser', ownerKey: 'browser', builds: null }),
]) as readonly Readonly<RunRegistryEntry>[];
/**
 * Record markers of reviewed compatibility owners (src/run-declarations.ts admits them). Declarations written for earlier
 * versions still name them and stay valid; no stored preset is read through them.
 */
export const RESERVED_RUN_MARKERS: readonly string[] = Object.freeze(['headset']);
