import { useState } from 'react';
import {
  Button,
  Cluster,
  CodeInput,
  DatePicker,
  DateRangePicker,
  Field,
  FormRow,
  IconPicker,
  Input,
  MoneyInput,
  NumberField,
  PasswordInput,
  PhoneInput,
  Select,
  Stack,
  Textarea,
  TimeField,
  Title,
} from '@eocrm/design-system';
import { Circle } from 'lucide-react';
import { DemoLayout } from './DemoLayout';
import { Example } from './Example';
import { getComponentFiles } from '../../lib/componentFiles';

const TAX = [{ value: 'vat', label: 'VAT 20%' }];
const noop = () => {};

/** Every single-line control at one size. `tests/control-heights` measures this row. */
function ControlRow({ size }: { size: 'sm' | 'md' | 'lg' }) {
  const [quantity, setQuantity] = useState<number | null>(4);
  return (
    <Stack gap="sm" data-testid={`controls-${size}`}>
      <Title order={3} size="sm">
        size=&quot;{size}&quot;
      </Title>
      <FormRow minColumnWidth="12rem">
        <Field label="Input">
          <Input size={size} defaultValue="Base unit 600" />
        </Field>
        <Field label="Textarea, one row">
          <Textarea size={size} minRows={1} />
        </Field>
        <Field label="NumberField">
          <NumberField size={size} value={quantity} onChange={setQuantity} />
        </Field>
        <Field label="MoneyInput">
          <MoneyInput
            size={size}
            value={{ amount: '245', currency: 'EUR' }}
            currencies={['EUR']}
            onChange={noop}
          />
        </Field>
        <Field label="Select">
          <Select size={size} options={TAX} value="vat" onChange={noop} />
        </Field>
        <Field label="Select, multiple">
          <Select size={size} options={TAX} value={['vat']} onChange={noop} multiple />
        </Field>
        <Field label="Select, multiple, empty">
          <Select size={size} options={TAX} value={[]} onChange={noop} multiple searchable />
        </Field>
        <Field label="DatePicker">
          <DatePicker size={size} value={null} onChange={noop} />
        </Field>
        <Field label="DateRangePicker">
          <DateRangePicker size={size} value={null} onChange={noop} />
        </Field>
        <Field label="TimeField">
          <TimeField size={size} value={{ hours: 9, minutes: 0 }} onChange={noop} />
        </Field>
        <Field label="PasswordInput">
          <PasswordInput size={size} />
        </Field>
        <Field label="PhoneInput">
          <PhoneInput size={size} value="" onChange={noop} />
        </Field>
        <Field label="CodeInput">
          <CodeInput size={size} value="" onChange={noop} />
        </Field>
      </FormRow>
      <Cluster gap="sm">
        <IconPicker
          size={size}
          aria-label="IconPicker"
          options={[{ value: 'dot', label: 'Dot', icon: <Circle size={16} /> }]}
          value="dot"
          onChange={noop}
        />
        <Button size={size}>Button</Button>
      </Cluster>
    </Stack>
  );
}

export function FormRowDemo() {
  return (
    <DemoLayout
      name="FormRow"
      description="Lays form fields side by side. Thin wrapper over Grid — responsive auto-fit by default (reflows to stacked when narrow), or a fixed column count."
      files={getComponentFiles('FormRow')}
      componentName="FormRow"
    >
      <Example
        title="Responsive (default)"
        description="Two fields sit side by side and drop to stacked as the container narrows — resize the window to see it reflow."
        code={`import { Field, FormRow, Input } from '@eocrm/design-system';

export function Demo() {
  return (
    <FormRow>
      <Field label="First name" required>
        <Input placeholder="Ada" />
      </Field>
      <Field label="Last name" required>
        <Input placeholder="Lovelace" />
      </Field>
    </FormRow>
  );
}`}
      >
        <FormRow>
          <Field label="First name" required>
            <Input placeholder="Ada" />
          </Field>
          <Field label="Last name" required>
            <Input placeholder="Lovelace" />
          </Field>
        </FormRow>
      </Example>

      <Example
        title="Fixed columns"
        description="columns={3} keeps an exact three-up layout at any width."
        code={`import { Field, FormRow, Input } from '@eocrm/design-system';

export function Demo() {
  return (
    <FormRow columns={3}>
      <Field label="City">
        <Input placeholder="London" />
      </Field>
      <Field label="State / Region">
        <Input placeholder="England" />
      </Field>
      <Field label="Postcode">
        <Input placeholder="SW1A" />
      </Field>
    </FormRow>
  );
}`}
      >
        <FormRow columns={3}>
          <Field label="City">
            <Input placeholder="London" />
          </Field>
          <Field label="State / Region">
            <Input placeholder="England" />
          </Field>
          <Field label="Postcode">
            <Input placeholder="SW1A" />
          </Field>
        </FormRow>
      </Example>

      <Example
        title="Controls line up"
        description="Form controls of the same size have the same height, so mixed fields share one line: 24 / 32 / 40px, and 44px on touch devices. A Textarea joins them with minRows={1}."
        code={`import { Field, FormRow, Input, NumberField, Textarea } from '@eocrm/design-system';

export function Demo() {
  return (
    <FormRow>
      <Field label="Name">
        <Input />
      </Field>
      <Field label="Description">
        <Textarea minRows={1} />
      </Field>
      <Field label="Quantity">
        <NumberField value={quantity} onChange={setQuantity} />
      </Field>
    </FormRow>
  );
}`}
      >
        <Stack gap="xl">
          <ControlRow size="sm" />
          <ControlRow size="md" />
          <ControlRow size="lg" />
        </Stack>
      </Example>
    </DemoLayout>
  );
}
