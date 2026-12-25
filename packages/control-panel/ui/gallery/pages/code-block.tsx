import { useEffect, useRef } from 'react';
import { copyWithStatus } from '/design-system/enhancers/job-log.js';
import { definePage } from '../library.ts';

const output = '[Example output]\nNo process is running.\nReady for review.';

function Copyable() {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const element = button.current!;
    const copy = () => copyWithStatus(element, async () => output);
    element.addEventListener('click', copy);
    return () => element.removeEventListener('click', copy);
  }, []);
  return (
    <div className="xrb-copy-block xrb-copy-block-area" style={{ width: '100%' }}>
      <pre className="xrb-code-block" id="example-output">{output}</pre>
      <button ref={button} type="button" id="example-copy" className="xrb-icon-button xrb-copy-action" aria-label="Copy output" data-app-icon="copy" />
    </div>
  );
}

export default definePage({
  description: 'Monospace output, with a button that copies it.',
  usedIn: 'Jobs, progress dialogs, Error dialog',
  variants: [
    { label: 'Output', plain: true, node: <pre className="xrb-code-block" style={{ width: '100%' }}>{output}</pre> },
    { label: 'Copy', plain: true, node: <Copyable /> },
  ],
  usage: {
    import: "import '/design-system/design-system.js';",
    code: '<div class="xrb-copy-block xrb-copy-block-area">\n  <pre class="xrb-code-block">…</pre>\n  <button class="xrb-icon-button xrb-copy-action" data-app-icon="copy" aria-label="Copy output"></button>\n</div>',
    live: <pre className="xrb-code-block">Ready for review.</pre>,
  },
});
