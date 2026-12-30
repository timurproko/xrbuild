## Decisions

- Only link-loss replies mean the Quest is unreachable: an adb timeout, a device reported offline, disconnected, being connected or not found, a closed, reset or broken transport, and adb's own reconnecting replies. An unauthorized listing asks to allow debugging and ends Play; every other failure ends Play as before. Nothing retries a refusal.
- Play's reach repeats as a whole: connect, the power read, sensor recovery, the browser and XR Build Dev lookups, the Quest's fingerprint, and the reverse mappings made before the run holds the Quest (the panel port, plus the Dev server port on the Meta Browser lane). Once the run holds the Quest, a dropped link ends the run as before.
- The wait is bound to the address Play first reached and to the Quest's private fingerprint read there. It reaches only that address, never another Wi-Fi Quest or the cable, and a different fingerprint at the address ends Play before anything is sent to that Quest.
- An XR Build Dev lookup the Quest did not answer is waited out, not read as XR Build Dev being absent, so a waited Play keeps the runtime lane.
- Over Wi-Fi the wake gate starts after the reach, so a wait for the link never counts as a wait for wake. Over the cable it starts before the reverse mappings, as before.
- The device status marks only a remembered Wi-Fi address that is not listed unauthorized as waiting. It carries no Quest, so the Runtime badge and the runtime Install offer stay off, and it is not a problem, so no warning row shows.
