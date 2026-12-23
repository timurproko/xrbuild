## Context

A plugin setting can already declare `inUse`: a JavaScript pattern over its input's hand status text and a label with `{1}`. The panel reads the host log's `[hands] <provider>: <text>` lines and shows the match as a chip in the app's Hands section. The tracker reports `Hand models run on CUDA`, `TensorRT` or `TensorRT (partly)` once while it starts, then later statuses. The overlay runs in the app page and reads only the host's debug channel, so it never saw that chip.

## Goals / Non-Goals

**Goals:** the overlay names the hand model engine a run actually used, for any plugin that declares it, with no plugin change; the frame card is titled Performance.

**Non-goals:** showing patterns whose lines cannot be listed (such as a version number), new plugin manifest fields, or colouring the engine row.

## Decisions

- **The panel lists the lines; the host compares strings.** Only patterns of the form `^text(choice|choice)text$` with literal text and escaped punctuation are listed. Each line is checked with the pattern itself, so a line the Hands chip would not match is never listed. The host's standard library is built without exceptions, where `std::regex` ends the process on a pattern it cannot compile, and JavaScript and ECMAScript `std::regex` patterns differ, so the host never compiles one.
- **Config shape.** `inUse: {"<provider>": [{"label": "...", "lines": {"<status text>": "<shown text>"}}]}` for the selected inputs only, at most 8 entries in all and 32 lines each, labels up to 80 bytes and texts up to 200, the channel's string limit. Packages validate the same shape and keep only selected inputs.
- **Session fields, not a new topic.** The host appends `inUse1`, `inUse2`, ... to the session declaration with the setting's label; a label two inputs share names its provider. The Session card lists them with no change, and the Performance card reads them through the session companion it already watches, now handed the session declaration too.
- **Last match wins and stays.** A later status that matches no line keeps the value, because the tracker overwrites its engine line within seconds. The value is null until a line matches.
- **Rows keep their place.** The Performance card rebuilds its in-use rows only from a session declaration. When the app stops the rows keep their labels and show --; a run that declares none has no rows.

## Risks / Trade-offs

- A pattern written in another shape shows only in the Hands section; the debug guide says which shape the overlay can show.
- An older host ignores `inUse` and declares no fields, so the card shows no row rather than a wrong one.
