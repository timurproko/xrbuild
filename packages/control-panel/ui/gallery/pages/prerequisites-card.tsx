import { useState, type ReactNode } from 'react';
import { Badge, Checkbox, Flex, Text } from '/design-system/components/index.ts';
import { PrerequisiteButton, PrerequisiteRow, PrerequisitesCard, PrerequisiteStatus, prerequisitePill, workingPill } from '/design-system/composites/index.ts';
import { definePage } from '../library.ts';

const ready = <PrerequisiteRow label="Android platform-tools (adb)" status={<PrerequisiteStatus pill={prerequisitePill('ready')} />} />;
const quest = <PrerequisiteRow label="Quest connected over USB" status={<Badge tone="warn">Asleep</Badge>} />;
const license = <Checkbox labelClassName="ds-setup-terms" label={<span className="ds-setup-label">I accept the <a href="#license">license</a></span>} />;

function Sample({ id, folded = false, children }: { id: string; folded?: boolean; children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(folded);
  return <div style={{ width: '100%' }}>
    <PrerequisitesCard idPrefix={`design-prerequisites-${id}`} listLabel="Before Play" collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)}
      summary={[{ text: '1 of 3 Ready', tone: 'warn' }, { text: 'Asleep', tone: 'warn' }]}>{children}</PrerequisitesCard>
  </div>;
}

export default definePage({
  description: 'What must be done before Play, one line each: the name, then its button when it has one, then its state pill at the right edge. A failure\'s reason, or what a row waits for when it is not its own button, shows under its row.',
  usedIn: 'Debug Tests',
  variants: [
    { label: 'Not ready', wide: true, node: <Sample id="not-ready">{ready}
      <PrerequisiteRow label="Test copy of the app" action={<PrerequisiteButton>Prepare</PrerequisiteButton>} status={<PrerequisiteStatus pill={prerequisitePill('not-ready', 'Not prepared')} />} />{quest}</Sample> },
    { label: 'Preparing', wide: true, node: <Sample id="preparing">{ready}
      <PrerequisiteRow label="Test copy of the app" action={<PrerequisiteButton disabled>Prepare</PrerequisiteButton>} status={<PrerequisiteStatus pill={workingPill('Preparing')} />} />{quest}</Sample> },
    { label: 'Failed', wide: true, node: <Sample id="failed">{ready}
      <PrerequisiteRow label="Packaging library" reason="EPERM: operation not permitted, unlink 'resvgjs.win32-x64-msvc.node'"
        action={<Flex as="span" gap={12} wrap={false}>{license}<PrerequisiteButton>Retry</PrerequisiteButton></Flex>} status={<PrerequisiteStatus pill={prerequisitePill('failed')} />} />{quest}</Sample> },
    { label: 'Waits for another row', wide: true, node: <Sample id="blocked">
      <PrerequisiteRow label="Test app package" action={<PrerequisiteButton>Build</PrerequisiteButton>} status={<PrerequisiteStatus pill={prerequisitePill('not-ready', 'Not built')} />} />
      <PrerequisiteRow label="Test app on the Quest" note="Needs Test app package first" status={<PrerequisiteStatus pill={prerequisitePill('not-ready')} />} />{quest}</Sample> },
    { label: 'Folded', wide: true, node: <Sample id="folded" folded>{ready}{quest}</Sample> },
  ],
  usage: {
    import: "import { PrerequisiteButton, PrerequisiteRow, PrerequisitesCard, PrerequisiteStatus, prerequisitePill, workingPill } from '/design-system/composites/index.ts';",
    code: '<PrerequisitesCard idPrefix="test-prerequisites" listLabel="Before Play" collapsed={collapsed} onToggle={toggle} summary={pills}>\n  <PrerequisiteRow label="Test copy of the app" action={<PrerequisiteButton onClick={prepare}>Prepare</PrerequisiteButton>}\n    status={<PrerequisiteStatus pill={prerequisitePill(\'not-ready\', \'Not prepared\')} />} reason={failure} />\n</PrerequisitesCard>',
    live: <Text as="p" variant="help">Not ready is the one yellow word for a row that waits for its button or for another row: its tooltip says why it waits for its button, and the line under its name what else it waits for. A running job names itself (Preparing, Installing).</Text>,
  },
});
