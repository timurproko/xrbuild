import { Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'Shows what to do next in a running Debug test, including when preparation needs attention: the step count under the step\'s name with Running at the right, the current step\'s substeps as dots, and every control (the answers, Next and Stop test) in one row at its foot in the answers\' large button, in view while the body scrolls. It hides the page below the header, whose run control stays in reach, and moves by its darker header band and drag handle.',
  usedIn: 'Debug Tests',
  variants: [
    { label: 'Blocked preparation', frame: { src: '/gallery/fixtures/dialogs.html?state=test-layout-conflict', height: 480 } },
    { label: 'Waiting, with Next', frame: { src: '/gallery/fixtures/dialogs.html?state=test-waiting', height: 320 } },
    { label: 'Setting change', frame: { src: '/gallery/fixtures/dialogs.html?state=test-layout-render-scale', height: 320 } },
    { label: 'Observation', frame: { src: '/gallery/fixtures/dialogs.html?state=test-observation', height: 320 } },
    { label: 'Substeps', frame: { src: '/gallery/fixtures/dialogs.html?state=test-substeps', height: 380 } },
    { label: 'Long title, with Next', frame: { src: '/gallery/fixtures/dialogs.html?state=test-long-title', height: 360 } },
    { label: 'App launch, with Next', frame: { src: '/gallery/fixtures/dialogs.html?state=test-app-launch', height: 320 } },
  ],
  usage: {
    import: "import { RunModal } from '/features/debug/run-modal.tsx';",
    code: '<RunModal spec={spec} run={run} pending={pending} stop={stop} next={next} answer={answer} />',
    live: <Text as="p" variant="help">Retry moves the sample to the observation. No headset is used and no answer is saved.</Text>,
  },
});
