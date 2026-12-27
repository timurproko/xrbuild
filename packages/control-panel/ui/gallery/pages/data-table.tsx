import { Button, DataTable, Help, Switch } from '/design-system/components/index.ts';
import { MenuItem, Popover } from '/design-system/composites/index.ts';
import { definePage } from '../library.ts';

const columns = ['Device', 'Type', { label: 'Tokens', title: 'Tokens this month', numeric: true }, 'Status'];

export default definePage({
  description: 'A counted table with a row heading, numeric columns and an optional actions column.',
  usedIn: 'Saved keys and Devices in Plugins > AI',
  variants: [
    { label: 'Devices', wide: true, node: <DataTable label="Devices" columns={columns} count={2} actions><tr>
      <th scope="row">Published page</th><td>Web page</td><td data-numeric="">0</td><td>Waiting</td>
      <td><span className="ds-button-row"><Button size="sm">Allow</Button><Popover icon="more" label="Actions for Published page">{close => <MenuItem onClick={() => close(true)}>Deny</MenuItem>}</Popover></span></td>
    </tr><tr>
      <th scope="row">Quest 3</th><td>Headset</td><td data-numeric="">1,240</td><td>Allowed</td>
      <td><Popover icon="more" label="Actions for Quest 3">{close => <MenuItem onClick={() => close(true)}>Revoke</MenuItem>}</Popover></td>
    </tr></DataTable> },
    { label: 'Saved keys', wide: true, node: <DataTable label="Saved keys" columns={['Name', 'Provider', 'Date', columns[2]!, 'Status', 'Use']} count={1} showHeading={false} actions><tr>
      <th scope="row">SHOWROOM_AI<Help>Last tested Mar 20, 1:00 PM</Help></th><td>Anthropic</td><td data-one-line="">Mar 19, 2026</td><td data-numeric="">4,421</td><td>Saved</td>
      <td><Switch bare aria-label="Use SHOWROOM_AI" defaultChecked /></td><td><Popover icon="more" label="Actions for SHOWROOM_AI">{close => <MenuItem onClick={() => close(true)}>Test</MenuItem>}</Popover></td>
    </tr></DataTable> },
  ],
  usage: {
    import: "import { DataTable } from '/design-system/components/index.ts'; import { MenuItem, Popover } from '/design-system/composites/index.ts';",
    code: '<DataTable label="Devices" columns={columns} count={devices.length} actions>{rows}</DataTable>',
  },
});
