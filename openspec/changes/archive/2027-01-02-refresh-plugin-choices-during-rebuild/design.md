## Decision

A page treats its plugin list as possibly incomplete while a Rebuild or Update job runs (a person's or the panel's background one), and until a list read that began after the job ended is shown. `ui/shared/models/plugin-rebuild.ts` holds that rule; the Apps page applies it to its plugins reads and the Hands page to its provider reads, each from the jobs the console already keeps.

Only a chosen item that is missing waits: a listed one stays choosable during the rebuild. Output's option source reads Refreshing for a missing saved provider (not a screen, nor a provider turned off), and Start's blocker does not name it meanwhile. Input counts its plugin facts as pending while they hide a saved multi-select choice, which keeps Hands checked and reads Refreshing as before the first plugins read. Skeleton provider passes Refreshing to the shared dropdown's busy label.
