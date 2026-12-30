import { useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { FolderTree, History, List, SlidersHorizontal, TriangleAlert } from 'lucide-react';
import {
  Button,
  Cluster,
  Input,
  Stack,
  Text,
  ToolWindows,
  type ToolWindow,
  type ToolWindowSizes,
  type ToolWindowsOpen,
} from '@eocrm/design-system';
import { DemoLayout } from './DemoLayout';
import { Example } from './Example';
import { ResizablePreview } from './ResizablePreview';
import { getComponentFiles } from '../../lib/componentFiles';

// The frame fills its parent, so every story gives it a height.
const frameStyle = {
  height: 360,
  border: 'var(--border-width) solid var(--color-border)',
};

/** Stand-in for VP's 3D view: what the frame wraps. */
function Viewport() {
  return (
    <div
      style={{
        height: '100%',
        display: 'grid',
        placeItems: 'center',
        background: 'var(--color-bg-sunken)',
      }}
    >
      <Text tone="muted">3D viewport</Text>
    </div>
  );
}

function Rows({ items }: { items: string[] }) {
  return (
    <Stack gap="xs" style={{ padding: 'var(--space-3)' }}>
      {items.map((item) => (
        <Text key={item} size="sm">
          {item}
        </Text>
      ))}
    </Stack>
  );
}

/** Search text survives closing and reopening the tool: panels stay mounted. */
function Catalog() {
  return (
    <Stack gap="sm" style={{ padding: 'var(--space-3)' }}>
      <Input aria-label="Поиск в каталоге" placeholder="Поиск" />
      <Rows items={['Стол', 'Стул', 'Шкаф', 'Полка']} />
    </Stack>
  );
}

const catalog: ToolWindow = {
  id: 'catalog',
  label: 'Каталог',
  icon: <FolderTree size={16} />,
  side: 'start',
  content: <Catalog />,
};
const properties: ToolWindow = {
  id: 'properties',
  label: 'Свойства',
  icon: <SlidersHorizontal size={16} />,
  side: 'start',
  content: <Rows items={['Ширина: 1200', 'Глубина: 600', 'Высота: 750']} />,
};
const list: ToolWindow = {
  id: 'list',
  label: 'Список',
  icon: <List size={16} />,
  side: 'start',
  group: 'bottom',
  content: <Rows items={['Стол — 1 шт.', 'Стул — 4 шт.']} />,
};
const journal: ToolWindow = {
  id: 'journal',
  label: 'Журнал',
  icon: <History size={16} />,
  side: 'end',
  group: 'bottom',
  content: <Rows items={['12:01 Добавлен стол', '12:03 Перемещён стул']} />,
};

/** Both edges, both groups: start/end side panels and the bottom area. */
const fullTools: ToolWindow[] = [catalog, { ...properties, side: 'end' }, list, journal];

const SIZES_KEY = 'playground.toolWindows.sizes';

function readSizes(): Partial<ToolWindowSizes> {
  try {
    return JSON.parse(localStorage.getItem(SIZES_KEY) ?? '{}') as Partial<ToolWindowSizes>;
  } catch {
    return {};
  }
}

function PersistedSizes() {
  const [sizes, setSizes] = useState(readSizes);
  return (
    <Stack gap="sm">
      <div style={frameStyle}>
        <ToolWindows
          tools={fullTools}
          defaultOpen={{
            start: 'catalog',
            end: 'properties',
            bottomStart: 'list',
            bottomEnd: 'journal',
          }}
          sizes={sizes}
          onSizeChange={(next) => {
            setSizes(next);
            try {
              localStorage.setItem(SIZES_KEY, JSON.stringify(next));
            } catch {
              // Storage unavailable: sizes still apply for this visit.
            }
          }}
        >
          <Viewport />
        </ToolWindows>
      </div>
      <Text size="sm" tone="muted">
        sizes: {JSON.stringify(sizes)}
      </Text>
    </Stack>
  );
}

const WARNINGS = ['Стол пересекает стену', 'Шкаф закрывает окно', 'У полки нет цены'];
const checkTools: ToolWindow[] = [
  catalog,
  {
    id: 'check',
    label: 'Проверить',
    icon: <TriangleAlert size={16} />,
    side: 'end',
    content: <Rows items={WARNINGS} />,
    count: WARNINGS.length,
    titleId: 'tool-windows-demo-check',
  },
];

function HeadingsAndCount() {
  const [open, setOpen] = useState<Partial<ToolWindowsOpen>>({ start: 'catalog', end: null });
  const showWarnings = () => {
    flushSync(() => setOpen((prev) => ({ ...prev, end: 'check' })));
    document.getElementById('tool-windows-demo-check')?.focus();
  };
  return (
    <Stack gap="sm">
      <Cluster>
        <Button onClick={showWarnings}>Показать замечания</Button>
      </Cluster>
      <Frame>
        <ToolWindows tools={checkTools} headingLevel={3} open={open} onOpenChange={setOpen}>
          <Viewport />
        </ToolWindows>
      </Frame>
    </Stack>
  );
}

function Frame({ children }: { children: ReactNode }) {
  return <div style={frameStyle}>{children}</div>;
}

export function ToolWindowsDemo() {
  return (
    <DemoLayout
      name="ToolWindows"
      componentName="ToolWindows"
      description="JetBrains-style tool window frame: tool strips on both edges whose buttons open resizable side and bottom panels around a main area. For a workspace like VP's 3D view with Каталог / Свойства panels."
      files={getComponentFiles('ToolWindows')}
    >
      <Example
        fullWidth
        title="One side, two tools"
        description="Both tools in the start strip's top group share the start area: opening one replaces the other. Type in Каталог's search, switch to Свойства and back — the text survives (panels stay mounted). Escape in a panel returns focus to its strip button."
        code={`<div style={{ height: 360 }}>
  <ToolWindows tools={[catalog, properties]} defaultOpen={{ start: 'catalog' }}>
    <Viewport />
  </ToolWindows>
</div>`}
      >
        <Frame>
          <ToolWindows tools={[catalog, properties]} defaultOpen={{ start: 'catalog' }}>
            <Viewport />
          </ToolWindows>
        </Frame>
      </Example>

      <Example
        fullWidth
        title="Both strips, both groups"
        description="Top-group tools open beside main (start / end); bottom-group tools open in the bottom area under it. With Список and Журнал both open they share the bottom area, split by a splitter."
        code={`const tools: ToolWindow[] = [
  { id: 'catalog', label: 'Каталог', icon: <FolderTree size={16} />, side: 'start', content: <Catalog /> },
  { id: 'properties', label: 'Свойства', icon: <SlidersHorizontal size={16} />, side: 'end', content: <Props /> },
  { id: 'list', label: 'Список', icon: <List size={16} />, side: 'start', group: 'bottom', content: <Items /> },
  { id: 'journal', label: 'Журнал', icon: <History size={16} />, side: 'end', group: 'bottom', content: <Log /> },
];

<ToolWindows tools={tools} defaultOpen={{ start: 'catalog', bottomStart: 'list' }}>
  <Viewport />
</ToolWindows>`}
      >
        <Frame>
          <ToolWindows tools={fullTools} defaultOpen={{ start: 'catalog', bottomStart: 'list' }}>
            <Viewport />
          </ToolWindows>
        </Frame>
      </Example>

      <Example
        fullWidth
        title="Headings, count and focus from the app"
        description="headingLevel makes panel titles headings. count shows on the strip button and is read with it, without renaming the panel. titleId lets the app move focus to the title: the button opens Проверить and focuses its heading."
        code={`const tools: ToolWindow[] = [
  { id: 'check', label: 'Проверить', count: warnings.length || undefined, titleId: 'check-title', /* … */ },
];

const showWarnings = () => {
  flushSync(() => setOpen((prev) => ({ ...prev, end: 'check' })));
  document.getElementById('check-title')?.focus();
};

<ToolWindows tools={tools} headingLevel={3} open={open} onOpenChange={setOpen}>
  <Viewport />
</ToolWindows>`}
      >
        <HeadingsAndCount />
      </Example>

      <Example
        fullWidth
        title="Resizing, persisted"
        description="Drag a splitter or focus it and use the arrows (Shift for bigger steps, Home / End for the limits). onSizeChange reports every key's rendered size on each committed resize; this story stores it in localStorage, so a reload keeps your layout."
        code={`const [sizes, setSizes] = useState<Partial<ToolWindowSizes>>(
  () => JSON.parse(localStorage.getItem('sizes') ?? '{}'),
);

<ToolWindows
  tools={tools}
  sizes={sizes}
  onSizeChange={(next) => {
    setSizes(next);
    localStorage.setItem('sizes', JSON.stringify(next));
  }}
>
  <Viewport />
</ToolWindows>`}
      >
        <PersistedSizes />
      </Example>

      <Example
        fullWidth
        title="Narrow: collapseBelow"
        description="At or below the frame's own width (md = 640px) an open tool shows as a sheet over main, one at a time, without splitters. Escape, Hide, its strip button or a click outside closes it. Drag the corner to widen the frame past 640px and the full layout returns."
        code={`<ToolWindows tools={tools} collapseBelow="md" defaultOpen={{ start: 'catalog' }}>
  <Viewport />
</ToolWindows>`}
      >
        <ResizablePreview initialWidth={480} style={{ height: 360 }}>
          <ToolWindows tools={fullTools} collapseBelow="md" defaultOpen={{ start: 'catalog' }}>
            <Viewport />
          </ToolWindows>
        </ResizablePreview>
      </Example>

      <Example
        fullWidth
        title="Right-to-left"
        description="Logical sides: under dir='rtl' the start strip and panel sit on the right, and splitter arrows follow the visual direction."
        code={`<div dir="rtl" style={{ height: 360 }}>
  <ToolWindows tools={tools} defaultOpen={{ start: 'catalog', bottomEnd: 'journal' }}>
    <Viewport />
  </ToolWindows>
</div>`}
      >
        <div dir="rtl" style={frameStyle}>
          <ToolWindows tools={fullTools} defaultOpen={{ start: 'catalog', bottomEnd: 'journal' }}>
            <Viewport />
          </ToolWindows>
        </div>
      </Example>
      <Example
        fullWidth
        title="Wider grab area: splitterHitArea"
        description="The grab area on each side of a splitter's 1px line: sm 4px (default), md 8px, lg 12px. It overlays the panels and takes no layout space, so the panels sit exactly where they do with sm."
        code={`<ToolWindows tools={tools} splitterHitArea="lg" defaultOpen={{ start: 'catalog', bottomStart: 'list' }}>
  <Viewport />
</ToolWindows>`}
      >
        <div style={frameStyle}>
          <ToolWindows
            tools={fullTools}
            splitterHitArea="lg"
            defaultOpen={{ start: 'catalog', bottomStart: 'list' }}
          >
            <Viewport />
          </ToolWindows>
        </div>
      </Example>
    </DemoLayout>
  );
}
