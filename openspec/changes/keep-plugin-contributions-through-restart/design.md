## Context

The panel says when it answers without its plugin services (`servicesAbsent` on the plugin list, `pluginServicesAbsent`
on each app). The Apps page already replaces such an answer with the last complete one. That last complete plugin list
was saved only while no Rebuild was pending, a rule from before the panel flagged absent services. Console tabs and run
controls come from panel extensions, which a page activates from `/api/panel-extensions`; a page that a restart
reloads starts with none until the new panel answers and each extension's module has loaded.

## Decisions

- Every plugin answer not flagged `servicesAbsent` is saved as the last known list, whatever the Rebuild state. The
  panel flags every case in which its services are missing (a reload or a problem), so an unflagged answer is complete;
  while a Rebuild is pending the panel still serves the services it has.
- The extension host keeps, in the browser, what each extension draws: its console tabs (id and label) and the drawing
  of each run control, saved after each extension read when it changed. A run control the current page does not show
  keeps the drawing another page saved.
- Only a page loaded under the restart handoff draws remembered contributions: a remembered tab is registered disabled,
  and a remembered run control is a disabled, inert copy of its last drawing in the same slot. Normal page loads are
  unchanged.
- The extension's own registration replaces its remembered tab of the same id, and its first run control replaces its
  remembered controls. Whatever is left when its activation ends goes, and so does everything remembered for an
  extension the panel's answer leaves out: that answer is complete, as the panel loads its extensions before it answers.
- Output keeps saying Refreshing while the new panel's display list is read: that value is really being read. The Jobs
  count stays live: the jobs of the old panel ended with it.

## Risks

- A remembered run control shows its last drawing, such as a recording state, until the extension mounts; it cannot be
  pressed meanwhile.
- A browser that cannot store the memory draws the contributions when they load, as before.
