# Design

## Context

No one has shown that Meta's capture service records the wearer view as video over the run's adb link. Its Stop command names no recording, and the recorder property is global, so neither proves whose recording is running.

## Goals / Non-Goals

Give a Quest run one saved log that settles whether a start command records, what file it makes and whether the clip decodes. No product capture route, no device property, pairing or mode change, and nothing deleted on the Quest.

## Decisions

- Try a short fixed list of start commands in order and log each one's source and the Quest's bounded answer.
- Stop and copy need positive ownership: a definite start reply, a recording seen, exactly one new file, and that file growing just before Stop. Otherwise nothing is sent and the log says a recording may still be on. The short interval between that check and Stop is accepted, and the run's instructions ask the wearer not to start a recording of their own.
- Bind the probe to its Debug test: the test's signal and the Play clock's cleanup cutoff are handed over when the test admits it, so nothing is sent to the Quest after the cutoff and the outcome is kept for that test's result.
- Report the Stop reply and the recorder's reading separately, so an idle recorder after a refused Stop is not credited to Stop.
- Copy the clip into the test's private result and read it with the shipped FFprobe and FFmpeg, keeping one frame. A tool that cannot finish leaves playback unverified, never broken.
