## Context

The panel already prerenders a page after a restart (`ui/features/shell/background-swap.js`); the hidden page reports through `localStorage` and is shown by navigating to its address. Chrome 159 activates a prerendered page 1 ms after the click, and it paints 44 to 102 ms later. Only DevTools attached to the page turns prerendering off.

## Decisions

- **One rule, owned by the menu.** `mountSectionPrerender` watches the menu's `hidden` attribute, so Apps (its own menu code) and every tool page (`mountToolNavigation`) share it. Targets are the menu items for Apps, Hands, Cameras and Debug that open the section's plain address on this origin, minus the page in view, at most four. Eagerness is `immediate`; Chrome allows ten immediate prerenders.
- **Hold side effects at the source and at the browser entry points.** `theme.js`, the first script of every page, makes a prerendering page hold writes until `prerenderingchange` and start `setInterval` timers then (held timers get negative ids). Streams, session routes and startup work that is not an interval wait on `whenShown` (`ui/shared/prerender.js`): the Hands page and live controls, the Apps and console event streams, the Debug run control and board, and the panel poll loop. A prerendered page cannot stop the Debug session it read when Chrome discards it.
- **Freshness.** `theme.js` raises `xrb-write` after each finished write. The menu loads its pages again after a write that changes what they read; the Hands session's status and heartbeat, the Cameras capture heartbeat and log lines are excluded because the Hands and Cameras pages send them continuously. Pages older than 30 seconds are loaded again on the next open.
- **Fallback.** No rule is added without speculation-rules support, in a hidden tab, during a restart or with data saver on. A click then loads the section normally.

## Risks / Trade-offs

- Up to four pages (about 4 MB of files) load per open menu, and each runs its startup reads out of sight.
- A held write that a prerendered page awaits at startup would delay its draw; none does today.
