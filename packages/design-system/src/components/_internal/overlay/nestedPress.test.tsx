import { useState, type ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button } from '../../Button';
import { CodeInput } from '../../CodeInput';
import { DatePicker } from '../../DatePicker';
import { DateRangePicker } from '../../DateRangePicker';
import { DropdownMenu } from '../../DropdownMenu';
import { Input } from '../../Input';
import { LiquidEditor } from '../../LiquidEditor';
import { Modal } from '../../Modal';
import { Popover } from '../../Popover';
import { Select } from '../../Select';
import { TimeField } from '../../TimeField';

const noop = () => {};

function Formula() {
  const [value, setValue] = useState('');
  return (
    <CodeInput
      aria-label="Field"
      value={value}
      onChange={setValue}
      suggest={(text) => ({
        from: 0,
        to: text.length,
        options: [{ insert: 'height', label: 'height' }],
      })}
    />
  );
}

function Template() {
  const [value, setValue] = useState('');
  return <LiquidEditor value={value} onChange={setValue} variables={[{ code: 'name' }]} />;
}

const field = () => screen.getByRole('combobox');
const option = () => screen.findByRole('option');

type Case = [name: string, child: ReactNode, open: (user: UserEvent) => Promise<Element>];
const cases: Case[] = [
  [
    'Select',
    <Select aria-label="Field" onChange={noop} options={[{ value: 'a', label: 'A' }]} />,
    async (user) => {
      await user.click(field());
      return option();
    },
  ],
  [
    'Input suggestions',
    <Input aria-label="Field" defaultValue="" suggestions={['alpha']} />,
    async (user) => {
      await user.type(field(), 'a');
      return option();
    },
  ],
  [
    'CodeInput',
    <Formula />,
    async (user) => {
      await user.type(field(), 'h');
      return option();
    },
  ],
  [
    'LiquidEditor',
    <Template />,
    async (user) => {
      await user.type(field(), '{{{{ n');
      return option();
    },
  ],
  [
    'DatePicker',
    <DatePicker aria-label="Field" value={null} onChange={noop} />,
    async (user) => {
      await user.click(screen.getByRole('button', { name: /calendar/i }));
      return (await screen.findAllByRole('gridcell'))[10];
    },
  ],
  [
    'DateRangePicker',
    <DateRangePicker aria-label="Field" value={null} onChange={noop} />,
    async (user) => {
      await user.click(screen.getByRole('button', { name: /calendar/i }));
      return (await screen.findAllByRole('gridcell'))[10];
    },
  ],
  [
    'TimeField',
    <TimeField aria-label="Field" value={{ hours: 9, minutes: 0 }} onChange={noop} />,
    async (user) => {
      await user.click(screen.getByRole('button', { name: /open time/i }));
      return within(await screen.findByRole('listbox', { name: 'Hours' })).getAllByRole(
        'option',
      )[0];
    },
  ],
  [
    'Modal',
    <Modal open onOpenChange={noop} aria-label="Dialog">
      <Modal.Body>In the modal</Modal.Body>
    </Modal>,
    () => screen.findByText('In the modal'),
  ],
];

describe('a press in a surface opened from inside a Popover (DS-133)', () => {
  it.each(cases)('%s: the popover stays open', async (_name, child, open) => {
    const user = userEvent.setup();
    render(
      <Popover defaultOpen>
        <Popover.Trigger>
          <Button>Edit</Button>
        </Popover.Trigger>
        <Popover.Content aria-label="Panel">
          <p>In the popover</p>
          {child}
        </Popover.Content>
      </Popover>,
    );
    fireEvent.pointerDown(await open(user));
    expect(screen.getByText('In the popover')).toBeInTheDocument();
  });

  it('chooses the pressed option of a Select', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <Popover defaultOpen>
        <Popover.Trigger>
          <Button>Edit</Button>
        </Popover.Trigger>
        <Popover.Content aria-label="Panel">
          <Select aria-label="Field" onChange={onChange} options={[{ value: 'a', label: 'A' }]} />
        </Popover.Content>
      </Popover>,
    );
    await user.click(field());
    await user.click(await option());
    expect(onChange.mock.calls[0][0]).toBe('a');
    expect(field()).toBeInTheDocument();
  });

  it('closes on a press in a surface opened from elsewhere on the page', async () => {
    const user = userEvent.setup();
    render(
      <>
        <Popover defaultOpen>
          <Popover.Trigger>
            <Button>Edit</Button>
          </Popover.Trigger>
          <Popover.Content aria-label="Panel">In the popover</Popover.Content>
        </Popover>
        <Input aria-label="Field" suggestions={['alpha']} />
      </>,
    );
    // Typed without a press, so the popover is still open.
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveFocus());
    act(() => field().focus());
    await user.keyboard('a');
    expect(screen.getByText('In the popover')).toBeInTheDocument();
    fireEvent.pointerDown(await option());
    expect(screen.queryByText('In the popover')).toBeNull();
  });

  it('closes on an outside press that page code stops on its way down', async () => {
    render(
      <>
        <Popover defaultOpen>
          <Popover.Trigger>
            <Button>Edit</Button>
          </Popover.Trigger>
          <Popover.Content aria-label="Panel">In the popover</Popover.Content>
        </Popover>
        <div onPointerDownCapture={(e) => e.stopPropagation()}>
          <p>Page</p>
        </div>
      </>,
    );
    fireEvent.pointerDown(screen.getByText('Page'));
    await waitFor(() => expect(screen.queryByText('In the popover')).toBeNull());
  });

  it('keeps the menu a popover was opened from', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu defaultOpen>
        <DropdownMenu.Trigger>
          <Button>Menu</Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <Popover defaultOpen>
            <Popover.Trigger>
              <DropdownMenu.Item closeOnSelect={false} onSelect={noop}>
                Move
              </DropdownMenu.Item>
            </Popover.Trigger>
            <Popover.Content aria-label="Panel">
              <Select aria-label="Field" onChange={noop} options={[{ value: 'a', label: 'A' }]} />
            </Popover.Content>
          </Popover>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(field());
    fireEvent.pointerDown(await option());
    expect(screen.getByText('Move')).toBeInTheDocument();
    expect(field()).toBeInTheDocument();
  });
});
