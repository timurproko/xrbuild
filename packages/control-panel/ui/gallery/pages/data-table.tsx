import { DataTable } from '/design-system/components/index.ts';
import { MenuItem, Popover } from '/design-system/composites/index.ts';
import { definePage } from '../library.ts';

const columns = ['Device', 'Type', { label: 'Tokens', title: 'Tokens this month', numeric: true }, 'Status'];

export default definePage({
  description: 'A counted table with a row heading, numeric columns and an optional actions column.',
  usedIn: 'Saved keys and Devices in Agents settings',
  variants: [{ label: 'Devices', wide: true, node: <DataTable label="Devices" columns={columns} count={1} actions><tr>
    <th scope="row">Quest 3</th><td>Headset</td><td data-numeric="">1,240</td><td>Allowed</td>
    <td><Popover icon="more" label="Actions for Quest 3">{close => <MenuItem onClick={() => close(true)}>Revoke</MenuItem>}</Popover></td>
  </tr></DataTable> }],
  usage: {
    import: "import { DataTable } from '/design-system/components/index.ts'; import { MenuItem, Popover } from '/design-system/composites/index.ts';",
    code: '<DataTable label="Devices" columns={columns} count={devices.length} actions>{rows}</DataTable>',
  },
});
