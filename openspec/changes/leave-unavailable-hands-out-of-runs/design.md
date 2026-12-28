## Decisions

- The hand input capability states the same Run rule the control panel and platform targets requirements already state:
  a managed Run leaves out a Hands tracker that cannot run and says why once in its log.
- Leaving Hand out is not a substitution: the saved input and Hands preset stay as they were, and no other tracker or
  WebXR source is started in its place.
- A deleted Hands preset still refuses a Run, and a Publish keeps leaving out only a native-only tracker.
