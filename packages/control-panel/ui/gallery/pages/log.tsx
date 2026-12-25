import { Log, LogEntry } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'A line of console output with its source and time.',
  usedIn: 'Logs drawer',
  variants: [
    { label: 'Info', wide: true, node: <Log><LogEntry badge="app" text="Information" time="12:00" /></Log> },
    { label: 'Warning', wide: true, node: <Log><LogEntry level="warn" badge="app" text="Warning" time="12:01" /></Log> },
    { label: 'Error', wide: true, node: <Log><LogEntry level="err" badge="app" text="Error" time="12:02" /></Log> },
    { label: 'Repeated', wide: true, node: <Log><LogEntry badge="hands" text="Tracking lost" count={3} time="12:03" /></Log> },
  ],
  usage: {
    import: "import { Log, LogEntry } from '/design-system/components/index.ts';",
    code: '<Log role="log">\n  <LogEntry level="warn" badge="app" text="Warning" time="12:01" />\n</Log>',
    live: <Log><LogEntry level="warn" badge="app" text="Warning" time="12:01" /></Log>,
  },
});
