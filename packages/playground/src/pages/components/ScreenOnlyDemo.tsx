import { Button, PageHeader, ScreenOnly, Stack, Table, Text } from '@eocrm/design-system';
import { DemoLayout } from './DemoLayout';
import { Example } from './Example';
import { getComponentFiles } from '../../lib/componentFiles';

const PARTS = ['Side panel', 'Shelf', 'Back panel', 'Door', 'Plinth', 'Drawer front'];
const MATERIALS = ['Oak veneer 18 mm', 'White melamine 16 mm', 'Birch plywood 12 mm'];

// Long enough to run over several sheets, so the repeated head is visible.
const CUTS = Array.from({ length: 60 }, (_, i) => ({
  id: i + 1,
  part: PARTS[i % PARTS.length],
  material: MATERIALS[i % MATERIALS.length],
  length: 420 + ((i * 137) % 1800),
  width: 120 + ((i * 53) % 480),
  quantity: 1 + (i % 4),
}));

export function ScreenOnlyDemo() {
  return (
    <DemoLayout
      name="ScreenOnly"
      componentName="ScreenOnly"
      description="Leaves its children out of print. On screen it adds no box of its own, so the children stay direct layout items of whatever wraps them. Print this page to see the shell, the buttons and the dark theme all drop out."
      files={getComponentFiles('ScreenOnly')}
    >
      <Example
        title="Buttons of a printed page"
        description="The buttons show on screen only. The table head repeats on every sheet and no row is split between two."
        code={`import { Button, PageHeader, ScreenOnly, Stack, Table } from '@eocrm/design-system';

export function CuttingList({ cuts }) {
  return (
    <Stack gap="md">
      <PageHeader>
        <PageHeader.Title order={2}>Cutting list</PageHeader.Title>
        <PageHeader.Subtitle>Order 1042, kitchen cabinets</PageHeader.Subtitle>
        <PageHeader.Actions>
          <ScreenOnly>
            <Button variant="secondary">Edit</Button>
            <Button onClick={() => window.print()}>Print</Button>
          </ScreenOnly>
        </PageHeader.Actions>
      </PageHeader>
      <Table density="dense" stickyHeader>
        {/* …Table.Header, Table.Body, Table.Footer */}
      </Table>
    </Stack>
  );
}`}
      >
        <Stack gap="md">
          <PageHeader>
            <PageHeader.Title order={2}>Cutting list</PageHeader.Title>
            <PageHeader.Subtitle>Order 1042, kitchen cabinets</PageHeader.Subtitle>
            <PageHeader.Actions>
              <ScreenOnly>
                <Button variant="secondary">Edit</Button>
                <Button onClick={() => window.print()}>Print</Button>
              </ScreenOnly>
            </PageHeader.Actions>
          </PageHeader>
          <Table density="dense" stickyHeader aria-label="Cutting list">
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>No.</Table.HeaderCell>
                <Table.HeaderCell>Part</Table.HeaderCell>
                <Table.HeaderCell>Material</Table.HeaderCell>
                <Table.HeaderCell align="end">Length, mm</Table.HeaderCell>
                <Table.HeaderCell align="end">Width, mm</Table.HeaderCell>
                <Table.HeaderCell align="end">Quantity</Table.HeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {CUTS.map((cut) => (
                <Table.Row key={cut.id}>
                  <Table.Cell>{cut.id}</Table.Cell>
                  <Table.Cell>{cut.part}</Table.Cell>
                  <Table.Cell>{cut.material}</Table.Cell>
                  <Table.Cell align="end">{cut.length}</Table.Cell>
                  <Table.Cell align="end">{cut.width}</Table.Cell>
                  <Table.Cell align="end">{cut.quantity}</Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
            <Table.Footer>
              <Table.Row>
                <Table.Cell colSpan={5}>Total pieces</Table.Cell>
                <Table.Cell align="end">{CUTS.reduce((sum, c) => sum + c.quantity, 0)}</Table.Cell>
              </Table.Row>
            </Table.Footer>
          </Table>
        </Stack>
      </Example>

      <Example
        title="Inside running text"
        description={'as="span" keeps the markup valid inside a paragraph.'}
        code={`<Text as="p">
  Cut along the grain.
  <ScreenOnly as="span"> Click a row to edit it.</ScreenOnly>
</Text>`}
      >
        <Text as="p">
          Cut along the grain.
          <ScreenOnly as="span"> Click a row to edit it.</ScreenOnly>
        </Text>
      </Example>
    </DemoLayout>
  );
}
