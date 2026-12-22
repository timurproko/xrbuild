## Why

The Apps page mixes markup construction and page control in a large entry module. React components can isolate its views while retaining the existing appearance and DOM contracts.

## What changes

- Move the Apps sidebar, header docks, menus and dialogs to React in independently verified steps.
- Keep existing selectors, user interactions and imperative extension mounts.
- Consolidate panel state behind the existing React store and reduce the entry module to bootstrap code.

## Capabilities

### Modified capabilities
- `control-panel`: The Apps page keeps its existing behavior while its views move to React.

## Impact

Control panel UI modules and their browser tests; no API or plugin contract changes are intended.
