## Context

The page before an Update's restart keeps a snapshot in sessionStorage for the page the restart loads (apps/last-known.js).
It held the apps, the run, the selected app's Run and Build views, the Debug choices and the app icons, not the screens or the
plugins. Output's options come from the screens and the display providers the plugins name; Input's Hands choice depends on
the plugins. Without them the new page drew both with Refreshing in place of their values. A screen's handle is issued by one
panel and lasts only in that panel's memory, so the screens the page before knew cannot be chosen on the new panel.

The page held its reads of the apps and plugins from the start of an Update until the restart. The hold ended only when the
page was replaced, carried on with the new panel, or the Update ended without a restart. The restart itself is owned by the
update-activation observer in the status bar, which the Apps page did not hear.

## Decisions

- The snapshot carries the screens and the plugins when the page had read both. The new page seeds them without marking
  them read and sets `state.knownLists`. A Run dropdown that would show its loading label while the lists are still the
  ones handed over keeps its value, is disabled, and shows Refreshing beside the value; once both lists are read, the
  dropdown follows its usual states again.
- The dropdown's new `busyDetail` draws the word through the same detail span an option's detail uses, for one choice and for
  several. Its Design page shows both.
- On an Update's new page the screens read starts with the page's first reads: it does not wait for the new panel's plugin
  discovery, and the startup chain awaits the same read instead of starting another one.
- The hold has two parts: the Update job's ('running', or 'restart' once done needing one) and its restart's ('waits',
  'restarting' or 'failed'), told by the update-activation observer through a `ds-update-restart` event on the document. Reads
  hold while the job runs, and after it while the restart is coming, unless the restart waits for a running app or failed.
  Each held read is kept by key and runs once when the hold lets go. A list read while the files are changed under the panel
  is still not kept for the snapshot.
- The plugin change notice's handler is one held read: its run settings, Debug presets, navigation and plugin reads go
  together once the hold lets go.

## Risks

- While a restart waits for a running app, the page reads the panel that still runs the code from before the Update: an app
  whose manifest uses something new can show the old code's answer until the restart, as before the earlier hold existed.
- The screens read on an Update's new page now starts beside the apps read and shares the browser's connections with it.
