## Decisions

- The page decides, at the XR frame that answers the request, because only it knows what the wearer sees there: the room shows
  when the session is immersive-ar, the page's background lets it through, and the output is not switched to VR. The panel's
  own idea of the mode can lag behind a live switch.
- The page answers such a request with `view=room` on the existing still route, with no body. The panel then takes the Quest's
  own photo through the capture service it already used as the mono fallback, over the same link: no new prompt, setting,
  session or camera access.
- A page from before this change uploads two eyes with `mode=mr` for any immersive-ar session. The panel cannot tell whether
  its wearer saw the room, so it takes the Quest's own photo, which shows what the wearer saw either way. A current page only
  uploads eyes for VR, with `mode=vr`.
- The room photo is a single JPEG recorded with `mode: mr` and no `mono` case or `scene` label, so the Recordings tile and viewer
  show it as an ordinary single photo. The refusal cases keep their mono wording.
- When the Quest's photo fails, its error reaches the person as the photo's error notice and no record is written; an empty
  app-only picture is never saved in its place.
- Meta's capture service gives one view. A temporary capture property reported to give both eyes is unconfirmed for stills over
  adb and changes a system property, so it is not used.
