## Decisions

- The page, not the system capture service, makes the stereo photo: it renders the scene through the frame's two views into
  an offscreen target, so no camera permission, new prompt or new XR session is needed and the session's opaque
  framebuffer is never read.
- The panel puts one request id in the page's existing live-settings poll; the page answers with a POST of the PNG, or a
  refusal reason, so a person reads why nothing was saved instead of waiting for a timeout.
- Eye separation is measured from the frame's two view poses and checked in the page and again in the panel (20 mm floor).
- The Meta Both Eyes route stays unused until a device check shows it gives two separable, synchronized files.

The panel knows a page can answer a still because that page's pointer poll says so (`eyes=1`); with no such poll the request fails at once as an old app instead of after the timeout. A page that polled but stopped within five seconds of the timeout is a lost link; one still polling is too slow. The page itself refuses at once when no session draws (no session) or the headset has hidden the session (paused), and when it gets no two distinct eye views.

Each case maps to one fixed sentence the Recordings tile and viewer show beside Mono. Only a stereo photo sets the side-by-side layout, so the Stereo mark follows the layout and a mono photo never carries it.

The test reuses the lane of the Headset VR and MR test (XR Build Dev, Dev server, per link) and takes a photo in each held appearance. The page, only when a test-only meta tag is present, draws one box per eye in that eye's own layer inside the photo's own two draws, so a photo whose halves come from two real views shows each box in its own half.
