## Context

`SettingsForm` draws a plugin's runtime or panel settings as one form whose fields sit in a two-column grid, with a
heading wherever `section` changes. The page saves the whole form on every change, reading each declared field from
`form.elements`. Configuration fields already fold under `<details class="xrb-disclosure">` with the summary Advanced.

## Decisions

- **Same flag, same control.** Runtime settings take the existing `advanced` flag and the existing disclosure look, so a
  plugin author learns one rule and the card shows one kind of Advanced control.
- **Last, whatever the section.** The disclosure is the card's last section, so an advanced field declared between other
  fields, or with its own `section`, moves into it and draws no heading of its own; no second Advanced heading repeats it.
- **Inside the form.** The disclosure is a child of the runtime form, so its inputs stay in `form.elements` while it is
  closed and the instant save keeps reading every declared field.
- **Section rhythm.** The disclosure takes the section heading's grid span, divider and top margin; its fields sit in a
  nested two-column grid. This changes `style.css`, so its audited setup resource pin moves with it.
- **Runtime settings only.** Panel settings keep refusing the flag; nothing asked for them.

## Risks

- A destination switch marked advanced would open its configuration inside the folded section; no plugin does this.
