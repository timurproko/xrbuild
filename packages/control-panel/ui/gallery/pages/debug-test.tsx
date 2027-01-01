import { Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'Shows what to do next in a running Debug test, including when preparation needs attention: the step\'s name across the full width, the step count under it, the running dot on the window\'s top-right corner as on a running app\'s row, the current step\'s substeps as dots, a timed wait\'s countdown, and the answers and Other in the answers\' large button. Stop and Next step sit in the header\'s run control, which stays in reach while the dialog hides the page below the header; the dialog moves by its darker header band and drag handle.',
  usedIn: 'Debug Tests',
  variants: [
    { label: 'Blocked before its first step', frame: { src: '/gallery/fixtures/dialogs.html?state=test-layout-conflict', height: 480 } },
    { label: 'Waiting', frame: { src: '/gallery/fixtures/dialogs.html?state=test-waiting', height: 320 } },
    { label: 'Timed wait', frame: { src: '/gallery/fixtures/dialogs.html?state=test-wait', height: 320 } },
    { label: 'Setting change', frame: { src: '/gallery/fixtures/dialogs.html?state=test-layout-render-scale', height: 320 } },
    { label: 'Observation', frame: { src: '/gallery/fixtures/dialogs.html?state=test-observation', height: 320 } },
    { label: 'Substeps', frame: { src: '/gallery/fixtures/dialogs.html?state=test-substeps', height: 380 } },
    { label: 'Longest step name', frame: { src: '/gallery/fixtures/dialogs.html?state=test-long-title', height: 360 } },
    { label: 'App launch', frame: { src: '/gallery/fixtures/dialogs.html?state=test-app-launch', height: 320 } },
    { label: 'Run control, Next ready', wide: true, frame: { src: '/gallery/fixtures/run-dock.html?state=test-next', height: 72 } },
    { label: 'Run control, question', wide: true, frame: { src: '/gallery/fixtures/run-dock.html?state=test-question', height: 72 } },
  ],
  usage: {
    import: "import { RunModal } from '/features/debug/run-modal.tsx';",
    code: '<RunModal spec={spec} run={run} pending={pending} answer={answer} />',
    live: <Text as="p" variant="help">Retry moves the sample to the observation. No headset is used and no answer is saved.</Text>,
  },
});
