// The line app-host prints about once a second from its main loop. The panel starts a run's Running phase at the first one, so a
// stand-in host that should count as started prints it (shape: HostStatusLine in src/host-status.ts).
export const STAND_IN_STATUS = `@status ${JSON.stringify({ uptimeS: 1, pageFps: 60, frameMs: 16.6, latencyMs: null, eyeW: 800, eyeH: 600, pageAgeMs: 10, handsHz: 0, handState: 'off', hands: 0, clients: 1 })}`;
/** The script of a stand-in host, printing its first status line before anything else unless it prints its own. */
export const reportsReady = (script: string): string => script.includes('@status') ? script : `console.log(${JSON.stringify(STAND_IN_STATUS)});\n${script}`;
