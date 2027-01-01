## Context

The camera previously used the screenshot library response after the Hands library had also replied. Neither library is needed to decide whether the running app can be photographed.

## Decisions

- Read the panel's capture eligibility and busy state without scanning the library. Keep capture validation on the server.
- Add the saved photo to Recordings from the capture response and ignore reads that would replace it with an older list.
- Use app preparation rather than Hand appearance's reference question to illustrate when no app is running.
