import { definePage } from '../library.ts';

export default definePage({
  description: 'A line of console output with its source and time.',
  usedIn: 'Logs drawer',
  variants: [
    { label: 'Info', plain: true, node: <div className="console" style={{ width: '100%' }}><div className="entry"><span className="src badge">app</span><span className="msg">Information</span><span className="time">12:00</span></div></div> },
    { label: 'Warning', plain: true, node: <div className="console" style={{ width: '100%' }}><div className="entry warn"><span className="src">app</span><span className="msg">Warning</span><span className="time">12:01</span></div></div> },
    { label: 'Error', plain: true, node: <div className="console" style={{ width: '100%' }}><div className="entry err"><span className="src">app</span><span className="msg">Error</span><span className="time">12:02</span></div></div> },
  ],
  usage: {
    import: "import '/design-system/design-system.js';",
    code: '<div class="console">\n  <div class="entry warn"><span class="src">app</span><span class="msg">Warning</span><span class="time">12:01</span></div>\n</div>',
  },
});
