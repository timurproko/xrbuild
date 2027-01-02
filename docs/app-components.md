# Apps are runnable scenes and component libraries

New projects, UI Kit, Launcher and Hello Cube have two entries:

| Entry | Responsibility |
| --- | --- |
| `src/main.tsx` | Mount the app, select its SDK options, own pagehide/HMR teardown |
| `src/index.ts` | Export components and props, with no bootstrap, timer, network or device side effects |
| `src/icon.js` or `src/icon.ts` | Preserve the existing independent 3D icon export |

A public entry must not import the run entry, global CSS/bootstrap or code that mounts on import. Construct disposable objects in committed effects or declarative scene elements, not module scope or abandoned render initializers. Each mounted instance owns its values and resources. Use ordinary props and providers for composition. Apps can optionally declare exposed library parameters for per-project control-panel settings as described below.

## Importing another app

UI Kit's public app entry exports `UiKitScene` plus its React controls. Launcher is a real consumer:

```tsx
import { Board, Button, Dialog, Label } from '@app/ui-components';
```

The template exports `AppScene` and `AppSceneProps`; another app can compose it inside its own SDK root:

```tsx
import { mountApp } from '@app/runtime/react';
import { AppScene } from '@scene/text-app';

const mount = mountApp(document.body, <AppScene title="Composed scene" />);
await mount.ready;
// On final departure, await mount.dispose().
```

Use ordinary package exports: Launcher declares `@app/ui-components` as a local workspace dependency, and the UI Kit app exports `./src/index.ts`. The runtime itself is one self-contained dependency, not an alias into the core checkout. An independent Copy vendors both dependencies. Retain the React plugin, `base: './'` and `resolve.dedupe: ['three', 'react', 'react-dom', '@react-three/fiber', 'lucide']`. A user-selected app may likewise export its scene through its own package declaration. No core path variable or filesystem allowance is needed. Install the declared consumer dependencies and use frozen locks for reproducibility.

Vite bundles those sources into the consumer. There are no remote React components, runtime import maps, shared module servers or extra renderers. The existing runtime loading of standalone app icons remains unchanged; it is not component-module sharing. Importing a library must succeed without a DOM or device. App-specific assets and icon/theme JSON stay relative to their source modules and retain required notices.

Full exported scenes include their authored lights/background. When composing several full scenes, the consuming app should deliberately choose their environment/composition rather than treating each as a separate application. Smaller controls and card components can be reused without their app bootstrap.

## UI Kit ownership and input

`@app/runtime/ui` still exports imperative classes without React. `@app/runtime/ui/react` exports Board, Button, Switch, Segmented, Slider, Dial, Trackball, Dialog, Label, Icon, GlassEdge, GlassCard, TextField, Keyboard, Swatches, OptionTiles, StepBar and Stepper. See the [UI Kit props/refs guide](../packages/ui-kit/README.md#react-components-optional). Every visible change to a kit component or an app screen follows the UI Kit's [design rules](../packages/ui-kit/README.md#design-rules): screenshot before and after in context, reuse the kit's tokens, and ship only what is clearly better.

Adapters reuse the existing control state machines. The SDK remains the only target arbiter, mouse binder, hand pipeline, camera/resize owner and final renderer. Controls update once per SDK frame, not per eye; Dialog owns its Close button. Callback changes do not cancel capture. Unmount removes subscriptions and cancels held targets before disposing owned resources; borrowed maps/children and the SDK renderer survive. No compatibility mouse echo is registered as another component click.

Constructor options are stable for an instance; use a React key for intentional reconstruction, never for a theme change. Mutable transforms, enabled/visible state, documented setters and event handlers update in place. A ref exposes the existing control, including dialog open/close and trackball axis. The Interactable showcase still disables controls immediately at the SDK boundary, while React keeps the declared state coherent.

## Mesh themes and app defaults

UI Kit supplies `default` (the unchanged rounded reference) and `accent` (solid accent bodies with soft fillets and a satin finish), covering every control, variant and primitive. Their layouts, target/contact bounds, timing, sounds and interaction traces are identical. Only visuals differ. See the [theme contract and selection guide](../packages/ui-kit/README.md#visual-theme-contract).

Each UI Kit-consuming app exports a plain, side-effect-free `uiKitTheme` declaration with `defaultTheme: 'default'` from its public entry. This remains a default ID; the separate manifest declaration below identifies exposed parameters and consumers. The app's run entry uses the same scene boundary as composition:

```tsx
import { UiKitThemeProvider } from '@app/ui-components';
import { LauncherScene, uiKitTheme } from '@scene/launcher';

// Use the app-declared default when there is no surrounding selection.
<LauncherScene />;
// A controlled prop selects a style for this app only.
<LauncherScene theme="accent" />;
// A surrounding consumer can select all inheriting UI Kit components.
<UiKitThemeProvider theme="accent"><LauncherScene /></UiKitThemeProvider>;
```

`UiKitSceneProps` and `LauncherSceneProps` accept an optional theme ID or complete immutable definition. Resolution is explicit control override, nearest explicit scene/provider choice, inherited choice, app-declared fallback, then library Default. A scene's fallback never masks a surrounding explicit provider. Runtime updates use the existing mount's `update` with the same component type, not a new key or SDK runtime. They retain values, capture, modal/axis state and Launcher's catalog/page/accepted navigation deadline while replacing only owned visuals. The App card's Theme control drives this existing prop/provider without changing rendering ownership.

Theme-owned geometry can change, so construction-time mesh mutations are not a persistent theme override. Stable control hosts, explicit supported visual options and borrowed maps/children retain their ownership. Standalone app icons and app-specific branding/environment remain unchanged.

## Exposed component parameters

Libraries declare optional `componentLibrary.parameters` in `app.json`, and may name their section and tab in a consuming app's App card with `componentLibrary.label` (non-blank text; the library app's name when absent). A choice has `type: 'choice'`, `label`, `options: [{ value, label }]` and `default`; a colour has `type: 'color'`, `label` and a lowercase `#rrggbb` `default`, and Settings edits it with the shared colour picker. Either may add `when: { <sibling>: <value> }` to show it only while sibling parameters have those values (UI Kit's Accent colour shows only for the Accent theme). The graphics-free `ComponentLibrary` / `ComponentMetadata` SDK types let authors check the same plain declaration in public code. UI Kit exports its typed `componentLibrary`; its manifest declaration is checked against registered theme metadata. That graphics-free metadata is available through the `@app/runtime/ui/theme-choices` package entry, so relocated embedded app sources never traverse back into an assumed checkout layout.

Three more kinds carry plain strings. A toggle has `type: 'toggle'` and a default of `on` or `off`. A several-of has `type: 'several'`, `options` (values without `|`) and a default listing chosen values joined by `|`; Settings shows it as a multiple select. A choice may add `optionsFrom: '<sibling>'` naming a several-of: it then offers only the values chosen there and its own options the sibling does not declare (Voice Assistant's Spoken language offers the chosen Languages and Detect automatically). Its default must be one the sibling does not declare; a value the sibling no longer holds reads as that default, and the change that drops it saves the default too. A heading has `type: 'heading'` and a `label` only, no default or value, and Settings draws it as a sub-heading above the parameters that follow it, with a line parting it from the settings before it (none above the first). A heading that adds `subtab: true` is a small tab instead, drawn like **Display → Controller**'s **Left** and **Right**: it holds the parameters after it up to the next such heading, other headings among them stay sub-headings, and the parameters before the first such heading stay above the small tabs, always shown. Such a heading takes no `when`, and a library has at most 8; a library with a `subtab` on any other kind, with any value but `true`, or with more is invalid. A small tab, and the library's tab, shows a warning dot while one of its settings has an error, its chosen microphone is not connected or an item it holds under `required` is not ready. The small tab last picked is remembered in this browser, and every small tab's settings save, change live, lock for the next start and return at Stop as the shown ones do. A device list has `type: 'device'`, `source: 'audio-input'` and the default `default`; Settings draws it as a dropdown with System default first, then the microphones of the computer showing Settings, each by the name in its first brackets (`Microphone (USB Desk Mic) (0fd9:00ca)` reads USB Desk Mic), or whole where it has none or where two would read the same. While the browser hides the names, the person's first opening of the dropdown, by pointer or keyboard, asks the browser for the microphone; once allowed, the open list fills with the names and the microphone is closed as soon as they are read. Loading the page never asks. If the question is closed or refused, System default stays usable and a line under the dropdown says how to allow it; a closed question is asked again at the next opening. Right-clicking the dropdown, or its context-menu key or Shift+F10, opens a menu with Refresh: while the names are hidden and the browser may still ask, also after a closed question, it asks for the microphone and then reads the list; otherwise it only reads the list again, and after a refusal the line stays. Its value is `default` or `device:<name>` with the device's full name; the name stays in the app's own settings on that computer, and the compiled metadata carries only the default. A chosen microphone that is not connected stays listed as not connected, and an app is expected to use the system default meanwhile and say so. A headset run uses the headset's own microphone, so with Headset chosen the dropdown shows Headset microphone, disabled, with no Refresh and no line, and the saved choice stays for Desktop and Browser. Any non-heading kind may add `lock: 'next-start'`: Settings shows it disabled while the app runs, and the settings route refuses a save that changes its value with a 400 until the app stops. The helpers `componentSeveralValues` and `componentToggleOn` read the saved strings.

A library may also list `componentLibrary.required`: at most 8 items an app using it needs on the computer before it runs, each `{ id, label, subtab }`. `id` is a unique lowercase kebab-case name XR Build knows how to check, `label` is what the person reads, and `subtab` names one of the library's `subtab: true` headings, which draws the item's state and its button; anything else makes the library invalid. XR Build reads each item as needed, in progress, ready or failed, and reads an id it does not know as failed. Today it checks `voice-models`, Voice Assistant's voice models. While an item is not ready, Play is disabled with a tooltip naming it and where to find it, such as `Voice models not ready: see Voice Assistant > Models`, its small tab and the library's tab show a warning dot, and a run or preview started anyway is refused with 409 and `details: { reason: 'required-items', items }`, on which the page opens the item's small tab instead of an error window. `GET /api/projects/<id>/required-items` returns `{ items }`, each with its `library`, `subtab`, `subtabLabel`, `state` and, when failed, `detail`. No panel code names the library.

Consumers explicitly declare origin-qualified library identities and parameter-to-scene-prop bindings:

```json
{
  "componentLibraries": {
    "bundled:ui-kit": {
      "props": { "theme": "theme" },
      "defaults": { "theme": "default" }
    }
  }
}
```

The **App** card below **Runtime** shows each library's controls after the app's own fields on Run, Publish and Build. A library app can consume its own parameters: UI Kit does, so its App card chooses the theme it shows when it runs. During a run, a theme change applies immediately without saving. Stop restores the saved theme in the App card. Settings that only take effect on the next start (Platform, Display, Input) are locked during a run. Fields are grouped by library and autosave through the normal project settings writer/API. Choices live in the consuming manifest's `componentSettings`, keyed by library identity and parameter, including user-owned effective settings for bundled apps. Saved values override consumer defaults, which override library defaults; other consumers and installed library sources are unchanged. If a referenced library is missing or archived, its fields are omitted without extra UI. Unrelated saves preserve its unchanged reference, defaults and saved selections; new selections or changed unavailable declarations are rejected until the library resolves again.

Discovery reads data only: no app entry executes, and a `workspace:` library never silently resolves to a `bundled:` library. Another library or choice parameter needs only declarations, not library-specific panel code. Declared package dependencies determine which components are bundled.

A runnable consumer can use `connectComponentSettings(metadata)` from the SDK and pass `settings.props` to its existing scene, subscribe with `mount.update`, then dispose the connection with its mount. The metadata contains the declaration and optional saved build snapshot; it is not another render owner. Launcher compiles these fields from its manifest in Vite rather than importing the writable JSON into its module graph, so an ordinary settings save does not trigger a development reload.

Managed native built/dev runs and browser built/dev previews read current values using their existing project/run or preview token/session/route identity. A small serial read polls once per second, only while subscribed, retains the last good values during a transient disconnect and stops on retired scope or teardown. A saved Theme edit updates the same Launcher mount and scene prop. Existing bundled-project idle/lease restrictions are unchanged: if normal settings cannot save while that project runs, stop, save and start again. Unmanaged standalone/published/packages have no live panel connection and use the saved snapshot compiled by their next build/package, or their declared defaults when no snapshot exists. No query theme selector or automatic device/service startup is added.

## three.js r188 WebGL

Use `three` 0.188.0 and `@types/three` 0.187.0 (0.188.0 types are not published yet; move `@types/three` to the same version once they are) and keep `three` in Vite's dedupe list for the app, runtime and Fiber/addons. Rebuild aligns the old exact pins (0.170.0 and 0.187.0) in apps with a managed runtime copy; independent apps and custom ranges remain author-owned. New projects carry the unchanged starter font and upstream notice in `assets/fonts/`. Rebuild supplies that same asset before advancing old dependency pins; the runtime's Vite plugin resolves legacy starter imports without editing scene files.

For app-owned WebGL code, replace deprecated `RGBELoader` with `HDRLoader`, size `SMAAPass` through its composer, and migrate old PCF-soft shadows to `PCFShadowMap` with an app-specific radius and bias check. `RenderPipeline` replaces node `PostProcessing`, not WebGL's `EffectComposer`. No renderer backend switch is required.

## Checking a migration

Preserve camera/frustum, lighting, geometry/material flags, animation timestamps/deltas, input policy, relative output and icon behavior. Check both native Mouse and replayed hands, including Mouse disabled and off-centre stereo operation. Physical capture must not also fire an emulated component click. Use the SDK's frame/input hooks, never a second Canvas event manager or animation loop.

Before/after proof uses fixed viewport, camera, clock and deterministic catalog/assets. Deterministic views require byte equality. Any renderer-noise tolerance must be measured against repeated unchanged baselines, bounded, confined to edge/antialias noise and documented; shifted, missing or recoloured elements are regressions. Actual hardware acceptance is separate from deterministic browser/host/hand fixtures.

## Voice Assistant

Voice Assistant (`embedded/projects/core/voice-assistant`) is a library app beside UI Kit. An app takes it with a package dependency on `@app/voice-assistant` and a `componentLibraries` entry for `bundled:voice-assistant` in `app.json`; an app without both loads none of it. Controls and custom actions register through `useVoiceControl` and `useVoiceAction` under a `VoiceAssistantProvider`; `@app/voice-assistant/ui-kit` has adapters for UI Kit's controls. A typed sentence is first read by rules for common commands in five languages, using the names the app declared as labels and aliases; one the rules do not fully understand goes to FunctionGemma 270M in a Web Worker, whose runtime is fetched when it loads and checked against pinned SHA-256 digests. Each call, from the rules or the model, is checked against the registered, visible controls and their ranges, and a passing call runs the handler a click would. One sentence is one undo step. A control declared in a window keeps the voice while it is shown: a cancel word presses the window's dismiss control and a control behind it is refused; a guarded control runs only when its own words are said, never on a model guess. While a text field takes dictation, a sentence that is only a command (done, next, back, undo, delete the last word, a control with its value) acts and every other sentence is written. The App card's Voice Assistant section holds its settings, and its Models small tab the voice models it needs; the ones marked next start apply at the following launch. With Developer view on, an overlay offers typed input, a log and a replay of 150 phrases in five languages scored against 90% (English) and 80% (others). `@app/voice-assistant/pill` exports the voice pill an app places under its panel: the microphone with its state ring, the input level as bars, one caption line that follows Captions, the result, the language heard and, when unsure, the question with a button for each answer as When unsure says. The project's README lists the test app and its checks.

The Models small tab downloads the commands model, both runtimes and the speech packs selected by Languages into the workspace after acceptance of the Gemma Terms of Use. XR Build remembers acceptance of the current terms for the user across apps and workspaces; a new terms version requires acceptance again. With all five default languages, the pinned files total 725.3 MB. A dropped connection is retried a few times, each retry continuing from the bytes already received; when the retries end, the Models tab keeps a short reason beside Download until the next press, which continues from those bytes. A damaged or outdated partial file starts again, and every file is still checked against its pinned size and SHA-256. Play waits while files are absent, and a Build points to the Models tab, naming files when the store is partial or damaged. Local packages include only the selected files and their licences, while published pages fetch from public hosts. Settings remain editable during a download, other apps can Run or preview, and language changes take effect at the next start.

On Desktop the host lets such an app listen: a run or package of an app with the `bundled:voice-assistant` entry carries `"microphone": true` in its host configuration, and the host then grants a request for the microphone alone made by the app's own page, its frame and the top frame both on the origin the host was launched with. It refuses the camera, screen capture, a request mixing them with the microphone, other origins and every request from an app without the entry, such as Launcher, and logs one `[host] microphone` line for each answer.

On Browser the same entry decides it: a run from a dev server frames the app in `pages/fullscreen-preview.html`, and for an app with the entry the launch adds `microphone=1` to that page's address, so the frame's `allow` delegates the microphone to the app's own origin alone. The browser still asks the person. An app without the entry gets no delegation and is refused without a question, even after a person allowed a voice app on the same panel. A built Browser run and a headset run open the app as the page itself, where the browser asks as it does for any page.
