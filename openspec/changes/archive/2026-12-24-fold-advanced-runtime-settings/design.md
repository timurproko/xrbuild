## Context

`SettingsForm` draws a plugin's runtime or panel settings as one form whose fields sit in a two-column grid, with a
heading wherever `section` changes. The page saves the whole form on every change, reading each declared field from
`form.elements`. Configuration fields already fold under `<details class="xrb-disclosure">` with the summary Advanced.

## Decisions

- **Same flag, same control.** Runtime settings take the existing `advanced` flag and the existing disclosure look, so a
  plugin author learns one rule and the card shows one kind of Advanced control.
- **At the end of its own section.** Each section's advanced fields fold into one disclosure after that section's other
  fields and before the next section heading, so they stay beside the fields they belong to. A field without a `section`
  belongs to the section before it, as for unfolded fields; the disclosure draws no heading of its own.
- **Inside the form.** The disclosure is a child of the runtime form, so its inputs stay in `form.elements` while it is
  closed and the instant save keeps reading every declared field.
- **No divider.** Like a publisher configuration's Advanced, the disclosure has no divider line or section margin; it
  sits one field gap below its section's fields and spans the grid, with its own fields in a nested two-column grid. The
  span changes `style.css`, so its audited setup resource pin moves with it.
- **Runtime settings only.** Panel settings keep refusing the flag; nothing asked for them.

## Risks

- A destination switch marked advanced would open its configuration inside the fold; no plugin does this.
