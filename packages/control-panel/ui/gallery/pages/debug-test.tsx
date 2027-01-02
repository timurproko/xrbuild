import { Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'The window every Debug test shows while it runs, with the same rows for every test: the test name, the step as the large title, the step line (the count alone, with one row of dots for the whole test at its right), one status line that says what happens now, what to do or what broke, and the buttons. Under the status line only when needed: a spinner with "Nothing to do" on waits, the panel\'s warning block on a problem (amber) or a failure (red), and a step\'s settings as name and value. A timed wait\'s countdown or the outcome sits at the status line\'s right. The running dot sits on the top-right corner as on a running app\'s row. A run that ends by itself stays on its result screen until Close. Stop and Next step sit in the header\'s run control; the window moves by its darker header band and scales with its corner handle.',
  usedIn: 'Debug Tests',
  variants: [
    { label: 'Working', frame: { src: '/gallery/fixtures/dialogs.html?state=test-working', height: 330 } },
    { label: 'Timed wait', frame: { src: '/gallery/fixtures/dialogs.html?state=test-wait', height: 340 } },
    { label: 'Instruction, a setting', frame: { src: '/gallery/fixtures/dialogs.html?state=test-instruction', height: 400 } },
    { label: 'Instruction', frame: { src: '/gallery/fixtures/dialogs.html?state=test-waiting', height: 300 } },
    { label: 'Question', frame: { src: '/gallery/fixtures/dialogs.html?state=test-question', height: 400 } },
    { label: 'Question about a setting', frame: { src: '/gallery/fixtures/dialogs.html?state=test-setting', height: 440 } },
    { label: 'Question, step dots', frame: { src: '/gallery/fixtures/dialogs.html?state=test-substeps', height: 420 } },
    { label: 'Confirm', frame: { src: '/gallery/fixtures/dialogs.html?state=test-confirm', height: 360 } },
    { label: 'Broken, can retry', frame: { src: '/gallery/fixtures/dialogs.html?state=test-broken', height: 420 } },
    { label: 'Package build failed', frame: { src: '/gallery/fixtures/dialogs.html?state=test-package-build', height: 320 } },
    { label: 'Package out of date', frame: { src: '/gallery/fixtures/dialogs.html?state=test-conflict', height: 420 } },
    { label: 'Problem while running', frame: { src: '/gallery/fixtures/dialogs.html?state=test-problem', height: 400 } },
    { label: 'Done', frame: { src: '/gallery/fixtures/dialogs.html?state=test-done', height: 340 } },
    { label: 'Failed', frame: { src: '/gallery/fixtures/dialogs.html?state=test-failed', height: 440 } },
    { label: 'Incomplete', frame: { src: '/gallery/fixtures/dialogs.html?state=test-incomplete', height: 440 } },
    { label: 'Prerequisite lost', frame: { src: '/gallery/fixtures/dialogs.html?state=test-lost', height: 420 } },
    { label: 'Longest step name', frame: { src: '/gallery/fixtures/dialogs.html?state=test-long-title', height: 400 } },
    { label: 'Run control, Next ready', wide: true, frame: { src: '/gallery/fixtures/run-dock.html?state=test-next', height: 72 } },
    { label: 'Run control, question', wide: true, frame: { src: '/gallery/fixtures/run-dock.html?state=test-question', height: 72 } },
  ],
  usage: {
    import: "import { RunModal } from '/features/debug/run-modal.tsx';",
    code: '<RunModal spec={spec} run={run} pending={pending} answer={answer} />',
    live: <Text as="p" variant="help">Relaunch step in the "Broken, can retry" sample moves it to the question. No headset is used and no answer is saved.</Text>,
  },
});
