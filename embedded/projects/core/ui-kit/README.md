# UI kit showcase

Authored spatial UI controls and icon, consuming the core SDK/UI kit directly through `XRB_CORE`. Mouse interaction works without optional hardware; compatible hand input is an explicit user choice. The product manifest defaults to desktop/no input and contains no deployment, package/signing identity or machine settings.

The run entry is `src/main.tsx`; `src/index.ts` exports `UiKitScene` and the React controls without mounting anything. The standalone icon entry remains `src/icon.ts`. Launcher aliases `@app/ui-components` to this public entry and bundles its controls into its own SDK runtime:

```tsx
import { Board, Button, Dialog, Label } from '@app/ui-components';
```

A consumer aliases the UI Kit React subpath before the imperative package root and deduplicates Three, React, React DOM and Fiber, as in this app's Vite config. Do not import `main.tsx` from another app. See the [component guide](../../../../packages/ui-kit/README.md#react-components-optional) for props, refs and ownership. The default appearance remains unchanged. `UiKitScene` accepts a controlled `theme` (`default`, `accent`, `glass` or `hardware`) and, for Accent, an `accentColor` (`#rrggbb`) the Accent bodies are built around; every style keeps identical layout and interactions. The Settings tab shows the Accent colour as Color, only while Accent is chosen. In development, `?theme=accent&accent=ff6a3d` previews a style in a browser. A surrounding `UiKitThemeProvider` is inherited unless an explicit scene/control choice overrides it. The public `uiKitTheme` declaration in `src/theme.ts` sets this app's fallback `defaultTheme` to `default`; the runnable entry uses that same scene boundary. Changing a provider/prop updates visuals in place without resetting held controls, axes or dialog state. The public typed `componentLibrary` and matching manifest metadata expose a Theme choice for consuming projects; discovery never mounts this showcase. This app also consumes its own Theme parameter, so the panel's Settings tab chooses the theme the showcase runs with, live while it runs. See the [theme guide](../../../../packages/ui-kit/README.md#visual-theme-contract).

`UiKitScene` shows the Glass card demo by default. Pass `glassCard={false}` to omit both its Show button and its card without moving the other controls or changing their reveal timing. The separate Dialog demo is unaffected by that option. Pass `segmentedTitle` to replace `Segmented` with a custom title in the same centered slot below the axis selector.

Build through the frozen embedded lane. Ordinary panel Rebuild writes user cache, never this source tree. Copy to workspace before editing, publishing or packaging. Web manifest/icon resources are included in the build without enabling publication or requesting a headset/camera session. Optional device use and physical accuracy are separate acceptance steps.
