## Decision

Use the run logger for the failed host request, then return from preflight. Keep the existing rebuild check outside that failure branch so a reported outdated build still stops the test. Exercise both paths through the Camera view runner with a stand-in panel.
