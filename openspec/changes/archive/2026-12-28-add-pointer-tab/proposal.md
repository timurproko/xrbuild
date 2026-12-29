## Why

Controller models and Hand ray sit in Display, cannot change while a Headset Run plays, and the controller hit dot has no settings: it cannot be recoloured, resized or restyled, and the ray colour is fixed.

## What changes

- Add a Pointer tab to Headset Run settings, shown while Hands or Controllers is on, with a live preview of the runtime's own ray, dot and controller model.
- Move Controller models and Hand ray from Display to Pointer, and order Controller models Off, Simple ray, Realistic.
- Add the pointer look as the Run value `headset.pointer`: ray colour, ray Dot on or off, dot style (filled, ring, ring with dot), dot scale and dot colour, stamped into Build and Publish.
- Change Controller models, Hand ray and the pointer look while a Headset Run plays, for that run only.

## Capabilities

### New capabilities
- `headset-pointer`: the Pointer tab, its values, the preview and live changes.

### Modified capabilities
- `controller-input`: rays and dots follow the pointer look.
- `controller-models`: models load on first use of Realistic and can be switched at runtime.

## Impact

Headset Run declaration and settings, portable Run values, manifest validation, the Build and Publish stamp, the panel's run-settings and a scoped read, the runtime's ray drawing and controller models. Starting values keep today's look.
