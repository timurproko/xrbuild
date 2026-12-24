## Context

The host's `core.session` declaration lists uptime, clients, hand state, tracking fps, hands, eye size, hand latency and
the frame governor line, then a field per input in-use value. It still publishes `pageFpsCap` in each session sample.
The Debug plugin's FPS card subscribes to the session topic for the tracking headline and draws `pageFpsCap` as its Page
rate limit row. The Session card draws only declared fields, so it shows the governor line and no page rate limit.

## Decisions

- **The page rate limit belongs to the FPS card; the governor line stays on the Session card.** This matches what the
  overlay draws today. Moving the governor line would be a product change, outside a correction of the guide and spec.
- **The requirement text keeps the session topic's page rate limit.** The topic still carries the value; only the card
  that shows it changes in the scenario.

## Risks / Trade-offs

None: no code changes.
