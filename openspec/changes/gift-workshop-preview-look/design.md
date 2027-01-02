# Design

- `Control.setTitleLayout` calls a `titleLayoutChanged` hook, so each control redraws its own status line in the short form; the bare value is chosen where the status is written, never patched by an app.
- The Stepper's unit is a kit option (`unit`, one text or one and many), so an app says "2 gifts" without writing the status itself.
- The black focused well in Accent came from a preview that the approved preview does not show; the focus ring now marks focus in every theme.
