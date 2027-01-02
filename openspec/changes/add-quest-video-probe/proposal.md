## Why

Headset Video stays unavailable because no one has shown that Meta's capture service records the wearer view as video
over the run's adb link. The probe gives a run on a Quest one saved log that settles it.

## What Changes

- Debug Tests gets two Headset video probe tests, Cable and Wi-Fi. Recording cap, Stop near the cap and Wi-Fi drop are not
  part of this change; they matter only if video records at all.
- The control panel gets `POST screenshots/headset-video-probe`, which only its own Debug test may call. It tries a fixed
  list of start commands on the run's link, logs each command's source and the Quest's bounded answer, and copies and reads
  the one clip its own recording made into the test's private result. It deletes nothing on the Quest: the log names the
  file, which can be removed by hand.
- The team reads the saved results. A person is asked only for the headset interaction and for any approval; using
  someone's own Quest first needs an approval that names the device, the app and room footage, possible audio and Meta
  account sync, the Wi-Fi disruption, that the clip stays on the Quest and in the result, and the time per run.
- The product is unchanged: Headset Video stays unavailable with its reason until a probe log proves a route.

## Capabilities

### Modified Capabilities

- `pc-checks`: the Headset video probe tests and their log.
