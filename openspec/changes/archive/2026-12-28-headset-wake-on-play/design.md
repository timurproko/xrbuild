## Decisions

- Only known sleep words count as asleep (Meta SLEEP or STANDBY, Android Asleep or Dozing). An unrecognized reading is unknown and never delays Play.
- The power read starts as soon as the headset is identified and overlaps PC preparation; a reading older than two seconds is read again before opening.
- A hold marker names a private fingerprint of the headset (never a serial or address) and the owning panel process. Recovery runs only for the same headset and never clears another live panel's hold. Taking, handing back and recovery are serialized, and no broadcast is sent unless the marker was saved.
- The gate applies to the initial Play and pre-open attempts only; an XR Build Dev reload after the app opened never wakes the headset again.
- Whether an app survives the headset sleeping again after hand-back is measured by the `wake` check on a real Quest, not assumed.
