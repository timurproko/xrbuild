## Decisions

- The page, not the system capture service, makes the stereo photo: it renders the scene through the frame's two views into
  an offscreen target, so no camera permission, new prompt or new XR session is needed and the session's opaque
  framebuffer is never read.
- The panel puts one request id in the page's existing live-settings poll; the page answers with a POST of the PNG, or a
  refusal reason, so a person reads why nothing was saved instead of waiting for a timeout.
- Eye separation is measured from the frame's two view poses and checked in the page and again in the panel (20 mm floor).
- The Meta Both Eyes route stays unused until a device check shows it gives two separable, synchronized files.
