import { useState } from 'react';
import {
  CodeInput,
  Field,
  FormRow,
  Input,
  ScrollArea,
  Stack,
  Table,
  Text,
  type CodeInputProps,
} from '@eocrm/design-system';
import { DemoLayout } from './DemoLayout';
import { Example } from './Example';
import { getComponentFiles } from '../../lib/componentFiles';
// A small formula language, only for this page: CodeInput itself knows none.
import { check, suggest, tokenize } from './codeInputFormula';
import formulaSource from './codeInputFormula.ts?raw';

const PARTS = [
  'Side panel',
  'Top panel',
  'Bottom panel',
  'Back panel',
  'Partition',
  'Shelf',
  'Door',
  'Drawer front',
  'Drawer box',
  'Plinth',
];
const PROPERTIES = [
  { name: 'Width', unit: 'mm', formula: 'width - 2 * material.thickness' },
  { name: 'Height', unit: 'mm', formula: 'if(height >= 900, height - 100, height)' },
  { name: 'Depth', unit: 'mm', formula: 'min(depth, 600) - material.thickness' },
  { name: 'Quantity', unit: 'pcs', formula: 'if(height >= 900, 3, 2)' },
  { name: 'Edge band', unit: 'mm', formula: 'sum(sections.width) + 2 * depth' },
];
const ROWS = PARTS.flatMap((part) => PROPERTIES.map((property) => ({ part, ...property })));
// One row starts with a mistake, so that the table shows one.
const FORMULAS = ROWS.map((row, i) => (i === 3 ? 'if(heigth >= 900, 3, 2)' : row.formula));

type FormulaInputProps = Omit<CodeInputProps, 'value' | 'onChange' | 'tokens'> & {
  initial: string;
};

function FormulaInput({ initial, ...props }: FormulaInputProps) {
  const [value, setValue] = useState(initial);
  return (
    <CodeInput
      suggest={suggest}
      {...props}
      value={value}
      onChange={setValue}
      tokens={tokenize(value)}
    />
  );
}

export function CodeInputDemo() {
  const [width, setWidth] = useState('if(height >= 900, 3, 2) * sum(sections.width)');
  const [quantity, setQuantity] = useState('if(heigth >= 900, 3, 2)');
  const [formulas, setFormulas] = useState(FORMULAS);

  const widthError = check(width);
  const quantityError = check(quantity);

  return (
    <DemoLayout
      name="CodeInput"
      componentName="CodeInput"
      description="Compact field for a formula or another short code: highlighting, marked errors and autocomplete for a language you supply."
      files={getComponentFiles('CodeInput')}
    >
      <Example
        title="Formula"
        description="Type a name to get suggestions, or press Ctrl+Space for all of them. Enter or Tab accepts, Escape closes, Undo takes an accepted one back. The field grows with its text."
        code={`import { useState } from 'react';
import { CodeInput } from '@eocrm/design-system';
import { check, suggest, tokenize } from './formula';

export function Demo() {
  const [value, setValue] = useState('if(height >= 900, 3, 2) * sum(sections.width)');
  const error = check(value);

  return (
    <CodeInput
      aria-label="Width formula"
      value={value}
      onChange={setValue}
      tokens={tokenize(value)}
      errors={error ? [error] : []}
      suggest={suggest}
    />
  );
}

// ---- formula.ts: your own language ----
${formulaSource}`}
      >
        <CodeInput
          aria-label="Width formula"
          value={width}
          onChange={setWidth}
          tokens={tokenize(width)}
          errors={widthError ? [widthError] : []}
          suggest={suggest}
        />
      </Example>

      <Example
        title="Sizes"
        description="The heights of Input: 24, 32 and 40px for one line."
        code={`<CodeInput size="sm" value={value} onChange={setValue} aria-label="Depth, small" placeholder="Formula, e.g. depth - 20" />
<CodeInput size="md" value={value} onChange={setValue} aria-label="Depth, medium" placeholder="Formula, e.g. depth - 20" />
<CodeInput size="lg" value={value} onChange={setValue} aria-label="Depth, large" placeholder="Formula, e.g. depth - 20" />`}
      >
        <Stack gap="sm">
          <FormulaInput
            initial=""
            size="sm"
            aria-label="Depth, small"
            placeholder="Formula, e.g. depth - 20"
          />
          <FormulaInput
            initial=""
            size="md"
            aria-label="Depth, medium"
            placeholder="Formula, e.g. depth - 20"
          />
          <FormulaInput
            initial=""
            size="lg"
            aria-label="Depth, large"
            placeholder="Formula, e.g. depth - 20"
          />
        </Stack>
      </Example>

      <Example
        fullWidth
        title="In a form, with an error"
        description="Field shows the text of the error, so the entry in errors has no message: with both, a screen reader would read it twice."
        code={`import { useState } from 'react';
import { CodeInput, Field, FormRow, Input } from '@eocrm/design-system';
import { check, suggest, tokenize } from './formula'; // see the first example

export function Demo() {
  const [value, setValue] = useState('if(heigth >= 900, 3, 2)');
  const error = check(value);

  return (
    <FormRow>
      <Field label="Part">
        <Input defaultValue="Shelf" />
      </Field>
      <Field label="Quantity" error={error?.message}>
        <CodeInput
          value={value}
          onChange={setValue}
          tokens={tokenize(value)}
          errors={error ? [{ start: error.start, end: error.end }] : []}
          suggest={suggest}
        />
      </Field>
    </FormRow>
  );
}`}
      >
        <FormRow>
          <Field label="Part">
            <Input defaultValue="Shelf" />
          </Field>
          <Field label="Quantity" error={quantityError?.message}>
            <CodeInput
              value={quantity}
              onChange={setQuantity}
              tokens={tokenize(quantity)}
              errors={quantityError ? [{ start: quantityError.start, end: quantityError.end }] : []}
              suggest={suggest}
            />
          </Field>
        </FormRow>
      </Example>

      <Example
        title="Multiline"
        description="Enter adds a line break and pasted ones stay. Without multiline, Enter does nothing and pasted line breaks become spaces."
        code={`import { useState } from 'react';
import { CodeInput } from '@eocrm/design-system';
import { suggest, tokenize } from './formula'; // see the first example

export function Demo() {
  const [value, setValue] = useState(\`if(
  height >= 900 and width > 600,
  max(sections.width),
  round(width / sections.count)
)\`);

  return (
    <CodeInput
      multiline
      aria-label="Shelf width"
      value={value}
      onChange={setValue}
      tokens={tokenize(value)}
      suggest={suggest}
    />
  );
}`}
      >
        <FormulaInput
          multiline
          aria-label="Shelf width"
          initial={`if(
  height >= 900 and width > 600,
  max(sections.width),
  round(width / sections.count)
)`}
        />
      </Example>

      <Example
        title="Read-only and disabled"
        description="A read-only field keeps its colours and can be selected and copied from. A disabled one is grey."
        code={`<CodeInput readOnly aria-label="Read-only" value="sum(sections.width)" onChange={() => {}} tokens={tokenize('sum(sections.width)')} />
<CodeInput disabled aria-label="Disabled" value="sum(sections.width)" onChange={() => {}} tokens={tokenize('sum(sections.width)')} />`}
      >
        <Stack gap="sm">
          <FormulaInput readOnly aria-label="Read-only" initial="sum(sections.width)" />
          <FormulaInput disabled aria-label="Disabled" initial="sum(sections.width)" />
        </Stack>
      </Example>

      <Example
        fullWidth
        title="50 formulas in a dense table"
        description="Small fields in a table that scrolls both ways. The list is never cut off by the table, and a long formula wraps instead of widening its column."
        code={`import { useState } from 'react';
import { CodeInput, ScrollArea, Table, Text } from '@eocrm/design-system';
import { check, suggest, tokenize } from './formula'; // see the first example

export function Demo({ rows }: { rows: { part: string; name: string; unit: string; formula: string }[] }) {
  const [formulas, setFormulas] = useState(rows.map((row) => row.formula));

  return (
    <ScrollArea maxHeight="md" aria-label="Part formulas">
      <Table density="dense" style={{ minWidth: 1200 }}>
        <Table.Header>
          <Table.Row>
            <Table.HeaderCell>Part</Table.HeaderCell>
            <Table.HeaderCell>Property</Table.HeaderCell>
            <Table.HeaderCell>Unit</Table.HeaderCell>
            <Table.HeaderCell>Formula</Table.HeaderCell>
            <Table.HeaderCell style={{ width: 260 }}>Problem</Table.HeaderCell>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {rows.map((row, i) => {
            const error = check(formulas[i]);
            return (
              <Table.Row key={i}>
                <Table.Cell>{row.part}</Table.Cell>
                <Table.Cell>{row.name}</Table.Cell>
                <Table.Cell>{row.unit}</Table.Cell>
                <Table.Cell>
                  <CodeInput
                    size="sm"
                    aria-label={\`\${row.part}: \${row.name}\`}
                    value={formulas[i]}
                    onChange={(value) => setFormulas((all) => all.map((f, j) => (j === i ? value : f)))}
                    tokens={tokenize(formulas[i])}
                    errors={error ? [error] : []}
                    suggest={suggest}
                  />
                </Table.Cell>
                <Table.Cell>{error && <Text size="sm" tone="danger">{error.message}</Text>}</Table.Cell>
              </Table.Row>
            );
          })}
        </Table.Body>
      </Table>
    </ScrollArea>
  );
}`}
      >
        <ScrollArea maxHeight="md" aria-label="Part formulas">
          <Table density="dense" style={{ minWidth: 1200 }}>
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>Part</Table.HeaderCell>
                <Table.HeaderCell>Property</Table.HeaderCell>
                <Table.HeaderCell>Unit</Table.HeaderCell>
                <Table.HeaderCell>Formula</Table.HeaderCell>
                <Table.HeaderCell style={{ width: 260 }}>Problem</Table.HeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {ROWS.map((row, i) => {
                const error = check(formulas[i]);
                return (
                  <Table.Row key={i}>
                    <Table.Cell>{row.part}</Table.Cell>
                    <Table.Cell>{row.name}</Table.Cell>
                    <Table.Cell>{row.unit}</Table.Cell>
                    <Table.Cell>
                      <CodeInput
                        size="sm"
                        aria-label={`${row.part}: ${row.name}`}
                        value={formulas[i]}
                        onChange={(value) =>
                          setFormulas((all) => all.map((f, j) => (j === i ? value : f)))
                        }
                        tokens={tokenize(formulas[i])}
                        errors={error ? [error] : []}
                        suggest={suggest}
                      />
                    </Table.Cell>
                    <Table.Cell>
                      {error && (
                        <Text size="sm" tone="danger">
                          {error.message}
                        </Text>
                      )}
                    </Table.Cell>
                  </Table.Row>
                );
              })}
            </Table.Body>
          </Table>
        </ScrollArea>
      </Example>
    </DemoLayout>
  );
}
