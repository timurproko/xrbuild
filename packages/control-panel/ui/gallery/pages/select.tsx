import { Button, dotStylePicture, Field, Grid, Select, SelectActionRow, SelectField } from '/design-system/components/index.ts';
import { APP_ICON_FALLBACK } from '/features/apps/app-icon.ts';
import { definePage } from '../library.ts';

// A round item's options draw their own pictures; these are the Pointer tab's dot styles in a sample colour.
const dotIcons = { dot: dotStylePicture('dot', '#7cc4ff'), ring: dotStylePicture('ring', '#7cc4ff') };

const pick = (name: string, value: string, options: string[], extra: object = {}) => ({ name, value, options, labels: Object.fromEntries(options.map(option => [option, option[0]!.toUpperCase() + option.slice(1)])), ...extra });

const examples = ['Aurora 2','Aurora-Pro','Aurora_Vision','Nova 1','Nova.2-Pro','Nova Vision','Vega Mini','Vega 2 XL','Vega-Pro'];
const modelGroups = Object.fromEntries(examples.map(model => [model, model.split(/[ ._-]/)[0]]));
// The gallery reads nothing from the panel's API, so its sample apps use the gallery's own pictures rather than the panel's
// app icons. The third address does not exist, so its fallback shows.
const apps = ['sample-blue', 'sample-green', 'missing'];
const appLabels = { 'sample-blue': 'Sample app', 'sample-green': 'Another app', missing: 'Icon that failed to load' };
const appIcons = { 'sample-blue': '/gallery/fixtures/sample-app-blue.svg', 'sample-green': '/gallery/fixtures/sample-app-green.svg', missing: '/shared/no-such-icon.svg' };

export default definePage({
  description: 'A dropdown list with a label, status marks, icons and compact sizes, or a pill beside actions. A usable choice accents the pill. In a two-column field grid, a dropdown left alone on the last row keeps one column. An icon is one line tall, so rows keep their height; one that fails to load shows the fallback. A swatch is a round item showing only the chosen icon, named by its button. A list still loading shows one label; a list read again over one known before keeps its value with the word beside it. Neither opens.',
  usedIn: 'Every settings form, Debug workspace and Screenshots filter (compact), Headset Run connection, Build package mode, Pointer dot style (swatch)',
  variants: [
    { label: 'Default', node: <SelectField label="Dropdown" hint="A dropdown with its label and a hint." {...pick('sample-select', 'two', ['one', 'two', 'three'], { controlled: true })} /> },
    { label: 'Scrolling plain list', node: <SelectField label="Language" {...pick('sample-scroll-plain', 'option-1', Array.from({length:18}, (_, i) => `option-${i+1}`))} /> },
    { label: 'Scrolling pill', node: <Select pill name="sample-scroll-pill" value={examples[0]} options={examples} groups={modelGroups} raw /> },
    { label: 'Scrolling multi-select', node: <SelectField label="Models" name="sample-scroll-multi" value={[examples[0], examples[2]]} multiple options={examples} groups={modelGroups} raw /> },
    { label: 'Searchable models', node: <SelectField label="Model" name="sample-search-model" value="Nova.2-Pro" raw
      options={['', ...examples]} groups={modelGroups} defaultLabel="Provider default" searchable={{ label:'Search models', empty:'No models found' }} /> },
    { label: 'Short list (no search)', node: <SelectField label="Model" name="sample-search-short" value="Aurora 2" raw options={examples.slice(0,7)} searchable /> },
    { label: 'Select with action', node: <SelectActionRow><Select {...pick('sample-select-action', 'local', ['local', 'cloud'])} /><Button size="sm">Refresh</Button></SelectActionRow> },
    { label: 'Compact', node: <SelectField label="Compact" {...pick('sample-compact', 'one', ['one', 'two'], { compact: true })} /> },
    { label: 'Pill', node: <Select pill fitOptions name="sample-pill" value="cable" options={['cable', 'wifi']} labels={{ cable: 'Cable', wifi: 'WiFi' }} title="How to reach the Quest" /> },
    { label: 'Pill without a choice', node: <Select pill name="sample-pill-unset" value="" options={['cable', 'wifi']} placeholder="Connection" /> },
    { label: 'Disabled pill', node: <Select pill disabled name="sample-pill-disabled" value="cable" options={['cable']} /> },
    { label: 'Loading pill', node: <Select pill name="sample-pill-loading" value="cable" options={['cable']} busyLabel="Checking…" /> },
    { label: 'Fit options', node: <SelectField label="Fit options" {...pick('sample-fit', 'one', ['one', 'a much longer option'], { fitOptions: true })} /> },
    { label: 'Align end', node: <SelectField label="Align end" {...pick('sample-end', 'one', ['one', 'two'], { compact: true, alignEnd: true })} /> },
    { label: 'Swatch', node: <Select swatch name="sample-swatch" value="ring" options={['dot', 'ring']} labels={{ dot: 'Dot', ring: 'Ring' }} icons={dotIcons} buttonAttributes={{ 'aria-label': 'Dot style, Ring' }} /> },
    { label: 'Disabled swatch', node: <Select swatch disabled name="sample-swatch-disabled" value="dot" options={['dot', 'ring']} labels={{ dot: 'Dot', ring: 'Ring' }} icons={dotIcons} buttonAttributes={{ 'aria-label': 'Dot style, Dot' }} /> },
    { label: 'Multiple', node: <SelectField label="Multiple" {...pick('sample-multi', ['one', 'three'] as unknown as string, ['one', 'two', 'three'], { multiple: true })} /> },
    { label: 'Marked', node: <SelectField label="Marked options" {...pick('sample-marked', 'ready', ['ready', 'warning', 'failed'], { marks: { ready: 'ok', warning: 'warn', failed: 'err' }, details: { ready: 'Verified', warning: 'Needs review', failed: 'Retry' } })} /> },
    { label: 'App icons', node: <SelectField label="App" name="sample-app-icons" value="sample-green" options={apps} labels={appLabels} icons={appIcons} iconFallback={APP_ICON_FALLBACK} /> },
    { label: 'Spoken status', node: <Select name="sample-signed-in" value="cloud" options={['local', 'cloud']} raw labels={{ local: 'This PC', cloud: 'Cloudflare (sample)' }}
      marks={{ cloud: 'ok' }} markLabels={{ cloud: 'Signed in' }} buttonAttributes={{ 'aria-label': 'Key storage', 'aria-description': 'Cloudflare (sample), Signed in' }} /> },
    { label: 'Signed in, local chosen', node: <Select name="sample-signed-in-on-pc" value="local" options={['local', 'cloud']} raw labels={{ local: 'This PC', cloud: 'Cloudflare (sample)' }}
      marks={{ cloud: 'ok' }} markLabels={{ cloud: 'Signed in' }} /> },
    { label: 'Signed-out status space', node: <Select name="sample-signed-out" value="cloud" options={['local', 'cloud']} raw labels={{ local: 'This PC', cloud: 'Cloudflare' }} marks={{}} /> },
    { label: 'Already added', node: <Select name="sample-already-added" value="" options={['anthropic', 'openai']} raw labels={{ anthropic: 'Anthropic', openai: 'OpenAI' }}
      checked={['anthropic']} disabledOptions={['anthropic']} disabledCheckTone="muted" momentary placeholder="Add provider" buttonAttributes={{ 'aria-label': 'Add provider' }} /> },
    { label: 'Alone on its row', wide: true, node: <Grid data-case-row="select-grid" style={{ width: '100%' }}>
      <SelectField label="Output" {...pick('sample-grid-output', 'window', ['window', 'fullscreen'])} />
      <SelectField label="Input" {...pick('sample-grid-input', 'mouse', ['mouse', 'hands'])} />
      <SelectField label="Eye width" {...pick('sample-grid-eye', 'auto', ['auto', 'narrow', 'wide'])} />
    </Grid> },
    { label: 'Error', node: <SelectField label="With an error" error="Choose another one." {...pick('sample-error', 'one', ['one', 'two'])} /> },
    { label: 'Loading', node: <SelectField label="Loading" {...pick('sample-busy', 'one', ['one'], { busyLabel: 'Checking…' })} /> },
    { label: 'Refreshing a known list', node: <SelectField label="Refreshing" {...pick('sample-busy-known', 'two', ['one', 'two'], { busyDetail: 'Refreshing' })} /> },
    { label: 'Refreshing a known multi-select', node: <SelectField label="Refreshing multiple" {...pick('sample-busy-known-multi', ['one', 'two'] as unknown as string, ['one', 'two', 'three'], { multiple: true, busyDetail: 'Refreshing' })} /> },
    { label: 'Disabled', node: <Field label="Disabled"><Select {...pick('sample-alone', 'one', ['one', 'two'], { disabled: true })} /></Field> },
  ],
  usage: {
    import: "import { Button, Select, SelectActionRow, SelectField } from '/design-system/components/index.ts';",
    code: `<SelectField label="Quality" name="quality" value="high" options={['low', 'high']} labels={{ low: 'Low', high: 'High' }} />
<SelectActionRow>
  <Select pill fitOptions name="connection" value="cable" options={['cable', 'wifi']} labels={{ cable: 'Cable', wifi: 'WiFi' }} />
  <Button size="sm">Refresh</Button>
</SelectActionRow>`,
    live: <SelectField label="Quality" {...pick('usage-quality', 'high', ['low', 'high'])} />,
  },
});
