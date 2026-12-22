## Why

Closing the panel server returned while a request whose page had disconnected was still running. A Run settings save in that state wrote into its workspace after close had returned, and failed against services close had already shut (`Debug is closed`). Tests that end right after a save, and Quit, could see that late write.

## What changes

- Shutdown waits for changes it already admitted, such as a save, before it closes the services they use.
- Close resolves only after every request handler already running has finished.
- Each wait is bounded by the panel's shutdown limit; shutdown then continues and logs what was still running.

## Capabilities

### Modified Capabilities

- `control-panel`: Panel server shutdown with requests in progress.

## Impact

Quit, Restart and test teardown close the panel server this way. A request still running when the panel closes can delay the end of shutdown by up to the shutdown limit for each wait; an idle panel closes as before. Request handling, refusals while closing and the existing waits for jobs, services and status reads are unchanged.
