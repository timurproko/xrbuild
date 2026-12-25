import type { ReactNode } from 'react';
import { Log, LogEntry } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

const Full = ({ children }: { children: ReactNode }) => <div style={{ width: '100%' }}>{children}</div>;

export default definePage({
  description: 'A line of console output with its source and time.',
  usedIn: 'Logs drawer',
  variants: [
    { label: 'Info', wide: true, node: <Full><Log><LogEntry badge="app" text="Information" time="12:00" /></Log></Full> },
    { label: 'Warning', wide: true, node: <Full><Log><LogEntry level="warn" badge="app" text="Warning" time="12:01" /></Log></Full> },
    { label: 'Error', wide: true, node: <Full><Log><LogEntry level="err" badge="app" text="Error" time="12:02" /></Log></Full> },
    { label: 'Repeated', wide: true, node: <Full><Log><LogEntry badge="hands" text="Tracking lost" count={3} time="12:03" /></Log></Full> },
  ],
  usage: {
    import: "import { Log, LogEntry } from '/design-system/components/index.ts';",
    code: '<Log role="log">\n  <LogEntry level="warn" badge="app" text="Warning" time="12:01" />\n</Log>',
    live: <Log><LogEntry level="warn" badge="app" text="Warning" time="12:01" /></Log>,
  },
});
