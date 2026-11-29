# Shared UI components

The Design page (`/design?case=main`) shows the shared components and their states. Reuse
`/design-system.css` and `/design-system.js` rather than copying product-specific styles.

## Compact dropdown

The compact dropdown uses the same select enhancement, keyboard handling, disabled states and
listbox as the standard dropdown, with a 28px control and smaller text:

```html
<label>Choice
  <select data-xrb-compact data-xrb-fit-options data-xrb-align="end">
    <option>First choice</option>
    <option>A longer choice</option>
  </select>
</label>
```

`enhanceSelects(document)` enhances these selects automatically, including dynamically added ones.
For a single select, call `enhanceSelect(select)` and retain its disposer.

- `data-xrb-compact`: shared compact size; omit it for standard fields.
- `data-xrb-fit-options`: stable intrinsic width sized to the longest option, without moving adjacent controls.
- `data-xrb-align="end"`: align the popup's right edge with the control, clamped to the viewport.

These flags are independent. Apps' Debug profile and the Design case picker reuse the compact
variant; the Fields and controls gallery includes enabled and disabled examples.

## Sidebar cards and add actions

Shared workspace sidebars fit their content, capped by available viewport height with internal
scrolling for longer lists. Hands and Debug use the same content-fit behavior for their right panels.
Shared add-action buttons retain a solid border in idle, hover and keyboard-focus states.
