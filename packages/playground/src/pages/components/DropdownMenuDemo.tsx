import { useState } from 'react';
import { Pin, Type, Calendar, Ruler } from 'lucide-react';
import { Avatar, Badge, Card, Text } from '@eocrm/design-system';
import { Button } from '@eocrm/design-system';
import { Cluster } from '@eocrm/design-system';
import { DropdownMenu } from '@eocrm/design-system';
import { Stack } from '@eocrm/design-system';
import { DemoLayout } from './DemoLayout';
import { Example } from './Example';
import { getComponentFiles } from '../../lib/componentFiles';

export function DropdownMenuDemo() {
  return (
    <DemoLayout
      name="DropdownMenu"
      componentName="DropdownMenu"
      description="Action menu opened from a trigger. Compound API — pair Trigger / Content / Item / Separator. Portaled, Floating-UI-positioned, full WAI-ARIA menu keyboard behavior."
      files={getComponentFiles('DropdownMenu')}
    >
      <Example
        title="Toolbar overflow"
        description={`"More" / overflow menu in a Cluster toolbar. Default align="start" anchors the menu to the trigger's left edge.`}
        code={`import { Button, Cluster, DropdownMenu } from '@eocrm/design-system';

export function Demo() {
  return (
    <Cluster gap="sm">
      <Button>New deal</Button>
      <Button variant="secondary">Filter</Button>
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <Button variant="secondary">More ▾</Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}}>Import CSV</DropdownMenu.Item>
          <DropdownMenu.Item onSelect={() => {}}>Export</DropdownMenu.Item>
          <DropdownMenu.Item onSelect={() => {}}>Bulk edit</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>
    </Cluster>
  );
}`}
      >
        <Cluster gap="sm">
          <Button>New deal</Button>
          <Button variant="secondary">Filter</Button>
          <DropdownMenu>
            <DropdownMenu.Trigger>
              <Button variant="secondary">More ▾</Button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content>
              <DropdownMenu.Item onSelect={() => {}}>Import CSV</DropdownMenu.Item>
              <DropdownMenu.Item onSelect={() => {}}>Export</DropdownMenu.Item>
              <DropdownMenu.Item onSelect={() => {}}>Bulk edit</DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu>
        </Cluster>
      </Example>

      <Example
        title="Table row actions (kebab)"
        description={`Ghost-button kebab at the row's right edge, menu aligned to the trigger's right (align="end") so it doesn't overflow the table.`}
        code={`import { Button, Cluster, DropdownMenu, Stack } from '@eocrm/design-system';

export function Demo() {
  return (
    <Stack gap="sm">
      <Cluster justify="between" gap="sm">
        <span>Acme Inc.</span>
        <DropdownMenu>
          <DropdownMenu.Trigger>
            <Button variant="ghost" aria-label="Row actions">⋯</Button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content align="end">
            <DropdownMenu.Item onSelect={() => {}}>View</DropdownMenu.Item>
            <DropdownMenu.Item onSelect={() => {}}>Archive</DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu>
      </Cluster>
      <Cluster justify="between" gap="sm">
        <span>Globex Corp.</span>
        <DropdownMenu>
          <DropdownMenu.Trigger>
            <Button variant="ghost" aria-label="Row actions">⋯</Button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content align="end">
            <DropdownMenu.Item onSelect={() => {}}>View</DropdownMenu.Item>
            <DropdownMenu.Item onSelect={() => {}}>Archive</DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu>
      </Cluster>
    </Stack>
  );
}`}
      >
        <Stack gap="sm">
          <Cluster justify="between" gap="sm">
            <span>Acme Inc.</span>
            <DropdownMenu>
              <DropdownMenu.Trigger>
                <Button variant="ghost" aria-label="Row actions">
                  ⋯
                </Button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Content align="end">
                <DropdownMenu.Item onSelect={() => {}}>View</DropdownMenu.Item>
                <DropdownMenu.Item onSelect={() => {}}>Archive</DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu>
          </Cluster>
          <Cluster justify="between" gap="sm">
            <span>Globex Corp.</span>
            <DropdownMenu>
              <DropdownMenu.Trigger>
                <Button variant="ghost" aria-label="Row actions">
                  ⋯
                </Button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Content align="end">
                <DropdownMenu.Item onSelect={() => {}}>View</DropdownMenu.Item>
                <DropdownMenu.Item onSelect={() => {}}>Archive</DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu>
          </Cluster>
        </Stack>
      </Example>

      <Example
        title="Destructive action with separator"
        description={`Group routine actions, drop a separator, end with a tone="danger" Delete. Reserve danger for irreversible destructive operations.`}
        code={`import { Button, Cluster, DropdownMenu } from '@eocrm/design-system';

export function Demo() {
  return (
    <Cluster gap="sm">
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <Button variant="secondary">Manage ▾</Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}}>Edit</DropdownMenu.Item>
          <DropdownMenu.Item onSelect={() => {}} shortcut="⌘D">
            Duplicate
          </DropdownMenu.Item>
          <DropdownMenu.Separator />
          <DropdownMenu.Item onSelect={() => {}} tone="danger">
            Delete
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>
    </Cluster>
  );
}`}
      >
        <Cluster gap="sm">
          <DropdownMenu>
            <DropdownMenu.Trigger>
              <Button variant="secondary">Manage ▾</Button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content>
              <DropdownMenu.Item onSelect={() => {}}>Edit</DropdownMenu.Item>
              <DropdownMenu.Item onSelect={() => {}} shortcut="⌘D">
                Duplicate
              </DropdownMenu.Item>
              <DropdownMenu.Separator />
              <DropdownMenu.Item onSelect={() => {}} tone="danger">
                Delete
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu>
        </Cluster>
      </Example>

      <Example
        title="Disabled item"
        description="Disabled items are skipped by keyboard nav, don't fire onSelect, and render dimmed."
        code={`import { Button, Cluster, DropdownMenu } from '@eocrm/design-system';

export function Demo() {
  return (
    <Cluster gap="sm">
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <Button variant="secondary">Actions ▾</Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}}>Available</DropdownMenu.Item>
          <DropdownMenu.Item onSelect={() => {}} disabled>
            Not yet permitted
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>
    </Cluster>
  );
}`}
      >
        <Cluster gap="sm">
          <DropdownMenu>
            <DropdownMenu.Trigger>
              <Button variant="secondary">Actions ▾</Button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content>
              <DropdownMenu.Item onSelect={() => {}}>Available</DropdownMenu.Item>
              <DropdownMenu.Item onSelect={() => {}} disabled>
                Not yet permitted
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu>
        </Cluster>
      </Example>

      <Example
        title="Trailing meta vs. keyboard shortcut"
        description="Two distinct trailing slots. shortcut is a keyboard hint. meta is secondary content about the item itself — a region code, a count, a badge. meta joins the accessible name (so two workspaces both named demo are distinguishable to a screen reader) but stays out of the typeahead label, so type-to-select still matches the bare label."
        code={`import { useState } from 'react';
import { Badge, Button, Cluster, DropdownMenu } from '@eocrm/design-system';

export function WorkspaceSwitcherExample() {
  const [workspace, setWorkspace] = useState('demo-eu');

  return (
    <Cluster gap="sm">
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <Button variant="secondary">Workspace \u25be</Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Group>
            <DropdownMenu.Label>Switch workspace</DropdownMenu.Label>
            <DropdownMenu.RadioGroup value={workspace} onValueChange={setWorkspace}>
              <DropdownMenu.RadioItem value="acme" meta="EU">
                acme
              </DropdownMenu.RadioItem>
              {/* Two rows legitimately share the slug "demo" — meta is what
                  tells them apart, visually and to a screen reader. */}
              <DropdownMenu.RadioItem value="demo-eu" meta="EU">
                demo
              </DropdownMenu.RadioItem>
              <DropdownMenu.RadioItem value="demo-ru" meta="RU">
                demo
              </DropdownMenu.RadioItem>
            </DropdownMenu.RadioGroup>
          </DropdownMenu.Group>
          <DropdownMenu.Separator />
          {/* meta and shortcut coexist: meta qualifies the item, shortcut is
              the key hint and stays rightmost. */}
          <DropdownMenu.Item onSelect={() => {}} meta="3 files" shortcut="\u2318D">
            Duplicate
          </DropdownMenu.Item>
          <DropdownMenu.Item onSelect={() => {}} meta={<Badge tone="info" size="sm">beta</Badge>}>
            Preview export
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>
    </Cluster>
  );
}`}
      >
        <WorkspaceSwitcherExample />
      </Example>

      <Example
        title="Multi-select filter (CheckboxItem)"
        description="Checkbox items toggle in place and don't close the menu by default — natural for a filter chip menu."
        code={`import { useState } from 'react';
import { Button, Cluster, DropdownMenu } from '@eocrm/design-system';

export function FilterExample() {
  const [active, setActive] = useState(true);
  const [pending, setPending] = useState(false);
  const [churned, setChurned] = useState(false);
  return (
    <Cluster gap="sm">
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <Button variant="secondary">Filter ▾</Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.CheckboxItem checked={active} onCheckedChange={setActive}>
            Active
          </DropdownMenu.CheckboxItem>
          <DropdownMenu.CheckboxItem checked={pending} onCheckedChange={setPending}>
            Pending
          </DropdownMenu.CheckboxItem>
          <DropdownMenu.CheckboxItem checked={churned} onCheckedChange={setChurned}>
            Churned
          </DropdownMenu.CheckboxItem>
        </DropdownMenu.Content>
      </DropdownMenu>
    </Cluster>
  );
}`}
      >
        <FilterExample />
      </Example>

      <Example
        title="Single-select sort (RadioGroup)"
        description="Radio items default to close-on-select — picking a sort closes the menu. Give each row a leading glyph via the `icon` prop (parity with Item) — passing it as a prop instead of inlining it into the label keeps first-letter typeahead working."
        code={`import { useState } from 'react';
import { Type, Calendar, Ruler } from 'lucide-react';
import { Button, Cluster, DropdownMenu } from '@eocrm/design-system';

export function SortExample() {
  const [sort, setSort] = useState('name');
  return (
    <Cluster gap="sm">
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <Button variant="secondary">Sort: {sort} ▾</Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.RadioGroup value={sort} onValueChange={setSort}>
            {/* Pass the glyph via \`icon\` (not inlined into children) so
                first-letter typeahead keeps matching the real label. */}
            <DropdownMenu.RadioItem value="name" icon={<Type size={14} aria-hidden="true" />}>
              Name
            </DropdownMenu.RadioItem>
            <DropdownMenu.RadioItem value="date" icon={<Calendar size={14} aria-hidden="true" />}>
              Date
            </DropdownMenu.RadioItem>
            <DropdownMenu.RadioItem value="size" icon={<Ruler size={14} aria-hidden="true" />}>
              Size
            </DropdownMenu.RadioItem>
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu>
    </Cluster>
  );
}`}
      >
        <SortExample />
      </Example>

      <Example
        title="Nested actions (Sub)"
        description={`A "More" submenu opens beside the parent. Hover to open after 100ms, or click. Use Escape to close just the sub, click outside to close everything.`}
        code={`import { Button, Cluster, DropdownMenu } from '@eocrm/design-system';

export function Demo() {
  return (
    <Cluster gap="sm">
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <Button variant="secondary">Actions ▾</Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}}>Edit</DropdownMenu.Item>
          <DropdownMenu.Item onSelect={() => {}}>Duplicate</DropdownMenu.Item>
          <DropdownMenu.Sub>
            <DropdownMenu.SubTrigger>Export</DropdownMenu.SubTrigger>
            <DropdownMenu.SubContent>
              <DropdownMenu.Item onSelect={() => {}}>CSV</DropdownMenu.Item>
              <DropdownMenu.Item onSelect={() => {}}>JSON</DropdownMenu.Item>
              <DropdownMenu.Item onSelect={() => {}}>PDF</DropdownMenu.Item>
            </DropdownMenu.SubContent>
          </DropdownMenu.Sub>
        </DropdownMenu.Content>
      </DropdownMenu>
    </Cluster>
  );
}`}
      >
        <Cluster gap="sm">
          <DropdownMenu>
            <DropdownMenu.Trigger>
              <Button variant="secondary">Actions ▾</Button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content>
              <DropdownMenu.Item onSelect={() => {}}>Edit</DropdownMenu.Item>
              <DropdownMenu.Item onSelect={() => {}}>Duplicate</DropdownMenu.Item>
              <DropdownMenu.Sub>
                <DropdownMenu.SubTrigger>Export</DropdownMenu.SubTrigger>
                <DropdownMenu.SubContent>
                  <DropdownMenu.Item onSelect={() => {}}>CSV</DropdownMenu.Item>
                  <DropdownMenu.Item onSelect={() => {}}>JSON</DropdownMenu.Item>
                  <DropdownMenu.Item onSelect={() => {}}>PDF</DropdownMenu.Item>
                </DropdownMenu.SubContent>
              </DropdownMenu.Sub>
            </DropdownMenu.Content>
          </DropdownMenu>
        </Cluster>
      </Example>

      <Example
        title="Grouped + labeled (Group + Label)"
        description="A combined menu — filters as checkboxes, sort as a radio group, both organized with labels. The View settings pattern."
        code={`import { useState } from 'react';
import { Button, Cluster, DropdownMenu } from '@eocrm/design-system';

export function ViewSettingsExample() {
  const [active, setActive] = useState(true);
  const [archived, setArchived] = useState(false);
  const [sort, setSort] = useState('name');
  return (
    <Cluster gap="sm">
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <Button variant="secondary">View ▾</Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Group>
            <DropdownMenu.Label>Show</DropdownMenu.Label>
            <DropdownMenu.CheckboxItem checked={active} onCheckedChange={setActive}>
              Active
            </DropdownMenu.CheckboxItem>
            <DropdownMenu.CheckboxItem checked={archived} onCheckedChange={setArchived}>
              Archived
            </DropdownMenu.CheckboxItem>
          </DropdownMenu.Group>
          <DropdownMenu.Separator />
          <DropdownMenu.Group>
            <DropdownMenu.Label>Sort by</DropdownMenu.Label>
            <DropdownMenu.RadioGroup value={sort} onValueChange={setSort}>
              <DropdownMenu.RadioItem value="name">Name</DropdownMenu.RadioItem>
              <DropdownMenu.RadioItem value="date">Date</DropdownMenu.RadioItem>
            </DropdownMenu.RadioGroup>
          </DropdownMenu.Group>
        </DropdownMenu.Content>
      </DropdownMenu>
    </Cluster>
  );
}`}
      >
        <ViewSettingsExample />
      </Example>

      <Example
        title="Account menu (Header)"
        description="A non-interactive identity header: Avatar, name, muted subline. Normal case, unlike Label. The Header is hidden from assistive tech, so the trigger's aria-label must carry the identity."
        code={`import { Avatar, Button, Cluster, DropdownMenu, Stack, Text } from '@eocrm/design-system';

export function AccountMenuExample() {
  return (
    <DropdownMenu>
      <DropdownMenu.Trigger>
        <Button variant="secondary" aria-label="Account: Zed Morgan (zed@example.com)">
          Account ▾
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="start">
        <DropdownMenu.Header>
          <Cluster gap="sm" align="center" wrap={false}>
            <Avatar name="Zed Morgan" />
            <Stack gap="xs">
              <Text weight="medium">Zed Morgan</Text>
              <Text tone="muted">zed@example.com</Text>
            </Stack>
          </Cluster>
        </DropdownMenu.Header>
        <DropdownMenu.Item onSelect={() => {}}>Profile</DropdownMenu.Item>
        <DropdownMenu.Item onSelect={() => {}}>Sign out</DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu>
  );
}`}
      >
        <DropdownMenu>
          <DropdownMenu.Trigger>
            <Button variant="secondary" aria-label="Account: Zed Morgan (zed@example.com)">
              Account ▾
            </Button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content align="start">
            <DropdownMenu.Header>
              <Cluster gap="sm" align="center" wrap={false}>
                <Avatar name="Zed Morgan" />
                <Stack gap="xs">
                  <Text weight="medium">Zed Morgan</Text>
                  <Text tone="muted">zed@example.com</Text>
                </Stack>
              </Cluster>
            </DropdownMenu.Header>
            <DropdownMenu.Item onSelect={() => {}}>Profile</DropdownMenu.Item>
            <DropdownMenu.Item onSelect={() => {}}>Sign out</DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu>
      </Example>

      <Example
        title="Custom indicators (ItemIndicator)"
        description="Checked items already get the accent-tinted row + 2px left accent for free. Use <DropdownMenu.ItemIndicator> as a direct child to add a custom glyph on top — a Pin icon, a colored dot for a label-color picker, a custom animated check, etc. Indicators only render when the parent item is checked / selected."
        code={`import { useState } from 'react';
import { Pin } from 'lucide-react';
import { Button, Cluster, DropdownMenu } from '@eocrm/design-system';

function ColorDot({ color }: { color: string }) {
  return (
    <span
      aria-hidden="true"
      style={{
        display: 'inline-block',
        width: 10,
        height: 10,
        borderRadius: 999,
        background: color,
      }}
    />
  );
}

export function CustomIndicatorExample() {
  const [color, setColor] = useState('blue');
  const [pinned, setPinned] = useState(false);
  return (
    <Cluster gap="sm">
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <Button variant="secondary">Label color ▾</Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.RadioGroup value={color} onValueChange={setColor}>
            <DropdownMenu.RadioItem value="red">
              <DropdownMenu.ItemIndicator>
                <ColorDot color="var(--color-danger)" />
              </DropdownMenu.ItemIndicator>
              Red
            </DropdownMenu.RadioItem>
            <DropdownMenu.RadioItem value="green">
              <DropdownMenu.ItemIndicator>
                <ColorDot color="var(--color-success)" />
              </DropdownMenu.ItemIndicator>
              Green
            </DropdownMenu.RadioItem>
            <DropdownMenu.RadioItem value="blue">
              <DropdownMenu.ItemIndicator>
                <ColorDot color="var(--color-accent)" />
              </DropdownMenu.ItemIndicator>
              Blue
            </DropdownMenu.RadioItem>
          </DropdownMenu.RadioGroup>
          <DropdownMenu.Separator />
          <DropdownMenu.CheckboxItem checked={pinned} onCheckedChange={setPinned}>
            <DropdownMenu.ItemIndicator>
              <Pin size={14} />
            </DropdownMenu.ItemIndicator>
            Pin to top
          </DropdownMenu.CheckboxItem>
        </DropdownMenu.Content>
      </DropdownMenu>
    </Cluster>
  );
}`}
      >
        <CustomIndicatorExample />
      </Example>
      <Example
        title="Context menu at the pointer"
        description='Right-click the card: anchorPoint opens the menu at the pointer (controlled open, align="start"). The ⋯ trigger still opens it normally and gets focus back on close.'
        code={`const [open, setOpen] = useState(false);
const [point, setPoint] = useState<{ x: number; y: number } | null>(null);

<Card
  onContextMenu={(e) => {
    e.preventDefault();
    setPoint({ x: e.clientX, y: e.clientY });
    setOpen(true);
  }}
>
  <Cluster justify="between" align="center">
    <Text>Q3 report.pdf</Text>
    <DropdownMenu
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setPoint(null); // opened from the ⋯ trigger: anchor to it
      }}
      anchorPoint={point}
    >
      <DropdownMenu.Trigger>
        <Button variant="ghost" size="sm" iconOnly aria-label="File actions">⋯</Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="start">
        <DropdownMenu.Item onSelect={() => {}}>Rename</DropdownMenu.Item>
        <DropdownMenu.Item onSelect={() => {}}>Download</DropdownMenu.Item>
        <DropdownMenu.Separator />
        <DropdownMenu.Item tone="danger" onSelect={() => {}}>Delete</DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu>
  </Cluster>
</Card>`}
      >
        <ContextMenuExample />
      </Example>
    </DemoLayout>
  );
}

function FilterExample() {
  const [active, setActive] = useState(true);
  const [pending, setPending] = useState(false);
  const [churned, setChurned] = useState(false);
  return (
    <Cluster gap="sm">
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <Button variant="secondary">Filter ▾</Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.CheckboxItem checked={active} onCheckedChange={setActive}>
            Active
          </DropdownMenu.CheckboxItem>
          <DropdownMenu.CheckboxItem checked={pending} onCheckedChange={setPending}>
            Pending
          </DropdownMenu.CheckboxItem>
          <DropdownMenu.CheckboxItem checked={churned} onCheckedChange={setChurned}>
            Churned
          </DropdownMenu.CheckboxItem>
        </DropdownMenu.Content>
      </DropdownMenu>
    </Cluster>
  );
}

function SortExample() {
  const [sort, setSort] = useState('name');
  return (
    <Cluster gap="sm">
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <Button variant="secondary">Sort: {sort} ▾</Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.RadioGroup value={sort} onValueChange={setSort}>
            <DropdownMenu.RadioItem value="name" icon={<Type size={14} aria-hidden="true" />}>
              Name
            </DropdownMenu.RadioItem>
            <DropdownMenu.RadioItem value="date" icon={<Calendar size={14} aria-hidden="true" />}>
              Date
            </DropdownMenu.RadioItem>
            <DropdownMenu.RadioItem value="size" icon={<Ruler size={14} aria-hidden="true" />}>
              Size
            </DropdownMenu.RadioItem>
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu>
    </Cluster>
  );
}

function ViewSettingsExample() {
  const [active, setActive] = useState(true);
  const [archived, setArchived] = useState(false);
  const [sort, setSort] = useState('name');
  return (
    <Cluster gap="sm">
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <Button variant="secondary">View ▾</Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Group>
            <DropdownMenu.Label>Show</DropdownMenu.Label>
            <DropdownMenu.CheckboxItem checked={active} onCheckedChange={setActive}>
              Active
            </DropdownMenu.CheckboxItem>
            <DropdownMenu.CheckboxItem checked={archived} onCheckedChange={setArchived}>
              Archived
            </DropdownMenu.CheckboxItem>
          </DropdownMenu.Group>
          <DropdownMenu.Separator />
          <DropdownMenu.Group>
            <DropdownMenu.Label>Sort by</DropdownMenu.Label>
            <DropdownMenu.RadioGroup value={sort} onValueChange={setSort}>
              <DropdownMenu.RadioItem value="name">Name</DropdownMenu.RadioItem>
              <DropdownMenu.RadioItem value="date">Date</DropdownMenu.RadioItem>
            </DropdownMenu.RadioGroup>
          </DropdownMenu.Group>
        </DropdownMenu.Content>
      </DropdownMenu>
    </Cluster>
  );
}

function ColorDot({ color }: { color: string }) {
  return (
    <span
      aria-hidden="true"
      style={{
        display: 'inline-block',
        width: 10,
        height: 10,
        borderRadius: 999,
        background: color,
      }}
    />
  );
}

function CustomIndicatorExample() {
  const [color, setColor] = useState('blue');
  const [pinned, setPinned] = useState(false);
  return (
    <Cluster gap="sm">
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <Button variant="secondary">Label color ▾</Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.RadioGroup value={color} onValueChange={setColor}>
            <DropdownMenu.RadioItem value="red">
              <DropdownMenu.ItemIndicator>
                <ColorDot color="var(--color-danger)" />
              </DropdownMenu.ItemIndicator>
              Red
            </DropdownMenu.RadioItem>
            <DropdownMenu.RadioItem value="green">
              <DropdownMenu.ItemIndicator>
                <ColorDot color="var(--color-success)" />
              </DropdownMenu.ItemIndicator>
              Green
            </DropdownMenu.RadioItem>
            <DropdownMenu.RadioItem value="blue">
              <DropdownMenu.ItemIndicator>
                <ColorDot color="var(--color-accent)" />
              </DropdownMenu.ItemIndicator>
              Blue
            </DropdownMenu.RadioItem>
          </DropdownMenu.RadioGroup>
          <DropdownMenu.Separator />
          <DropdownMenu.CheckboxItem checked={pinned} onCheckedChange={setPinned}>
            <DropdownMenu.ItemIndicator>
              <Pin size={14} />
            </DropdownMenu.ItemIndicator>
            Pin to top
          </DropdownMenu.CheckboxItem>
        </DropdownMenu.Content>
      </DropdownMenu>
    </Cluster>
  );
}

function WorkspaceSwitcherExample() {
  const [workspace, setWorkspace] = useState('demo-eu');

  return (
    <Cluster gap="sm">
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <Button variant="secondary">Workspace ▾</Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Group>
            <DropdownMenu.Label>Switch workspace</DropdownMenu.Label>
            <DropdownMenu.RadioGroup value={workspace} onValueChange={setWorkspace}>
              <DropdownMenu.RadioItem value="acme" meta="EU">
                acme
              </DropdownMenu.RadioItem>
              {/* Two rows legitimately share the slug "demo" — meta is what
                  tells them apart, visually and to a screen reader. */}
              <DropdownMenu.RadioItem value="demo-eu" meta="EU">
                demo
              </DropdownMenu.RadioItem>
              <DropdownMenu.RadioItem value="demo-ru" meta="RU">
                demo
              </DropdownMenu.RadioItem>
            </DropdownMenu.RadioGroup>
          </DropdownMenu.Group>
          <DropdownMenu.Separator />
          {/* meta and shortcut coexist: meta qualifies the item, shortcut is
              the key hint and stays rightmost. */}
          <DropdownMenu.Item onSelect={() => {}} meta="3 files" shortcut="⌘D">
            Duplicate
          </DropdownMenu.Item>
          <DropdownMenu.Item
            onSelect={() => {}}
            meta={
              <Badge tone="info" size="sm">
                beta
              </Badge>
            }
          >
            Preview export
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>
    </Cluster>
  );
}

function ContextMenuExample() {
  const [open, setOpen] = useState(false);
  const [point, setPoint] = useState<{ x: number; y: number } | null>(null);

  return (
    <Card
      onContextMenu={(e) => {
        e.preventDefault();
        setPoint({ x: e.clientX, y: e.clientY });
        setOpen(true);
      }}
    >
      <Cluster justify="between" align="center">
        <Text>Q3 report.pdf</Text>
        <DropdownMenu
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (next) setPoint(null); // opened from the ⋯ trigger: anchor to it
          }}
          anchorPoint={point}
        >
          <DropdownMenu.Trigger>
            <Button variant="ghost" size="sm" iconOnly aria-label="File actions">
              ⋯
            </Button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content align="start">
            <DropdownMenu.Item onSelect={() => {}}>Rename</DropdownMenu.Item>
            <DropdownMenu.Item onSelect={() => {}}>Download</DropdownMenu.Item>
            <DropdownMenu.Separator />
            <DropdownMenu.Item tone="danger" onSelect={() => {}}>
              Delete
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu>
      </Cluster>
    </Card>
  );
}
