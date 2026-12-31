## Decisions

- The drawer is a control-panel React module that reads photos through the screenshots route and takes through the
  Recorder's route; the plugin's own browser entry is an empty declaration. Plugin entries are plain modules and cannot
  use the design-system components.
- New data always goes to the user profile folder, even when the workspace has its own `.xrbuild`; reading merges both.
- Opening a tile or playing locally never reaches a running app; only "Replay in running app" does.
