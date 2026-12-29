## Why

An Update held by conflicting workspace files presents a success mark and a dead-end result instead of a useful choice. Give people a clear view of the affected files and a safe way to continue.

## What changes

- Present the approved file and log dialog when conflicting workspace files require a choice.
- Back up affected local copies in Git before the person chooses to update them.
- Log the data needed to diagnose an unexpected held update.

## Interaction

Cancel leaves local files unchanged without updating. Update saves copies before replacing conflicting files.
