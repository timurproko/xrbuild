import { definePage } from '../library.ts';

const frame = (state: string, height = 360) => ({ src: `/gallery/fixtures/settings-card.html?state=${state}`, height });

export default definePage({
  description: "The Runtime and Application cards: an app's run settings in sections that fold into tabs.",
  usedIn: 'Apps',
  variants: [
    { label: 'All sections', wide: true, frame: frame('full', 900) },
    { label: 'Compact tabs', wide: true, frame: frame('compact', 300) },
    { label: 'Attention', wide: true, frame: frame('attention', 900) },
    { label: 'Fewest sections', wide: true, frame: frame('minimal', 260) },
  ],
  usage: {
    import: "import { showSettingsCard } from '/features/settings/settings-card.tsx';",
    code: 'showSettingsCard(host, model); // model: general, mouse, hands, debug, render, app',
    live: <p className="xrb-help">The tiles above are drawn by this call with sample data.</p>,
  },
});
