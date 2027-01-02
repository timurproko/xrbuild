## Why

Headset Video stays unavailable because no one has shown that Meta's capture service records the wearer view as video
over the run's adb link. The probe gives a run on a Quest one saved log that settles it.

## What Changes

- Debug Tests gets five Headset video probe tests: Cable, Wi-Fi, Recording cap, Stop near the cap and Wi-Fi drop. A first
  run on a real Quest is Cable and Wi-Fi only; the other three run only if those clips record.
- The control panel gets `POST screenshots/headset-video-probe`, which only its own Debug test may call. It tries a fixed
  list of start commands on the run's link, logs each command's source and the Quest's bounded answer, copies and reads
  each clip it made into the test's private result, and removes a clip from the Quest only after a verified copy.
- The team reads the saved results. A person is asked only for the headset interaction and for any approval; using
  someone's own Quest first needs an approval that names the device, the app and room footage, possible audio and Meta
  account sync, the Wi-Fi disruption, local retention and the time per run.
- The product is unchanged: Headset Video stays unavailable with its reason until a probe log proves a route.

## Capabilities

### Modified Capabilities

- `pc-checks`: the Headset video probe tests and their log.
