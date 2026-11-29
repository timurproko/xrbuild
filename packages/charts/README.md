# @xr-build/charts

Dependency-free chart primitives shared by panel modules and app pages: `graph` (line history), `bars`
(per-sample bars coloured by thresholds) and `meter` (a value against a total). The control panel serves this
folder at `/charts/`, so a browser module imports `/charts/index.js`.

```js
import { graph, bars, meter } from '/charts/index.js';
const fps = graph(element, { series: [{ key: 'fps' }], good: 57, warn: 30 });
fps.update({ fps: 59.8 });
fps.dispose();
```

- Each primitive is created on an element, takes data through `update()` and releases everything in `dispose()`,
  which empties the element. No timers, observers or listeners are installed.
- Colours and type come from the design system's custom properties (`--accent`, `--ok`, `--warn`, `--err`,
  `--muted`, `--line`, `--fg`, `--font-mono`), read on every update so a theme change shows on the next one. A page
  without the panel stylesheet gets built-in colours.
- Thresholds: `good` and `warn`; when `good < warn` lower values are better (for example milliseconds).

The library does not depend on the Debug module; Debug cards are one of its users. Add a primitive here with its
first user. Tests: `node --test "test/**/*.test.js"`.
