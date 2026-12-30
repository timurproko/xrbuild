## Why

Domain decides where a built Windows package keeps its settings, logs and hand tracking cache, yet it sat on App General for every app and platform, and no preset could hold it. A person with a studio Domain had to retype it, and Browser and Headset apps showed a field that never reaches their packages.

## What changes

- Domain moves from App General to a Main tab, the first tab of the Runtime block, shown for Desktop on Run and for Station or Desktop on Build. Headset and Browser have no Main tab.
- Domain is a Desktop Run value (`main.domain`), so Run presets save and restore it, and Station, which builds from Desktop's values, shares it.
- Build freezes the Domain of the Run values it admitted into the package's storage contract.
- A Domain already in the app's own settings keeps showing and keeps the same folder. A preset without a Domain keeps the app's own, and an explicit empty Domain means no Domain.
- The Domain hint shows the folder path alone.

## Impact

The control panel's Run values, Settings card, Build and its tests, the windows-package-storage and control-panel specifications, the development notes and the README. The native host, the storage contract version, built packages, existing data folders and app settings files do not change.
