## Decisions

- The reading lives in `headset-adb.ts`. The headset clock is read with `logcat -d -v epoch -t 1` before TAKE_SCREENSHOT; after
  the pull and removal the log is read with `-T <clock>` and a filter for the preference line and `media_sync_*` and
  `auto_sync_*` events, each second for up to 8 s, stopping at `media_sync_succeed` or `auto_sync_not_allow`.
- Only fixed words leave the parser: an event name must match `(media|auto)_sync_[a-z_]{2,40}`; nothing else of a line is kept.
  Timing is seconds after the headset clock read before the photo; before or after the removal compares that to this PC's
  elapsed time from the same moment. The headset's last log line can be a little old, so timing is a bound, not a stopwatch.
- The reading never fails a photo; a log that cannot be read is `unread`.
- The test reads each photo's window again through a panel route that answers the same fixed words, so an upload after the
  photo step's 8 s still counts.
- The note state (seen, Got it) is one small file in the user profile's recordings folder, so Got it is per PC.
- The reading never holds the photo: it runs after the photo is saved and pulled, ends when the run or panel ends, and ends at the next capture's clock so two photos never share a line. Only the Headset stereo photos test asks the capture route to wait for it.
