import { render, screen, fireEvent } from '@testing-library/react';
import { Splitter } from './Splitter';

function setup(over: Partial<Parameters<typeof Splitter>[0]> = {}) {
  const onChange = vi.fn();
  const onCommit = vi.fn();
  render(
    <Splitter
      orientation="vertical"
      value={300}
      min={200}
      max={400}
      step={10}
      bigStep={50}
      direction={1}
      pxPerUnit={1}
      label="Resize"
      onChange={onChange}
      onCommit={onCommit}
      {...over}
    />,
  );
  return { onChange, onCommit, sep: screen.getByRole('separator') };
}

describe('Splitter', () => {
  afterEach(() => vi.restoreAllMocks());

  it('exposes separator aria values', () => {
    const { sep } = setup({ value: 300.4, controls: 'p1', valueText: '45%' });
    expect(sep).toHaveAttribute('aria-orientation', 'vertical');
    expect(sep).toHaveAttribute('aria-valuenow', '300');
    expect(sep).toHaveAttribute('aria-valuemin', '200');
    expect(sep).toHaveAttribute('aria-valuemax', '400');
    expect(sep).toHaveAttribute('aria-valuetext', '45%');
    expect(sep).toHaveAttribute('aria-controls', 'p1');
    expect(sep).toHaveAttribute('aria-label', 'Resize');
    expect(sep).toHaveAttribute('tabindex', '0');
  });

  it('steps with arrows, bigStep with Shift, and commits', () => {
    const { sep, onChange, onCommit } = setup();
    fireEvent.keyDown(sep, { key: 'ArrowRight' });
    expect(onChange).toHaveBeenLastCalledWith(310);
    expect(onCommit).toHaveBeenLastCalledWith(310);
    fireEvent.keyDown(sep, { key: 'ArrowLeft', shiftKey: true });
    expect(onChange).toHaveBeenLastCalledWith(250);
  });

  it('applies direction', () => {
    const { sep, onChange } = setup({ direction: -1 });
    fireEvent.keyDown(sep, { key: 'ArrowRight' });
    expect(onChange).toHaveBeenLastCalledWith(290);
  });

  it('Home/End jump to bounds', () => {
    const { sep, onChange } = setup();
    fireEvent.keyDown(sep, { key: 'Home' });
    expect(onChange).toHaveBeenLastCalledWith(200);
    fireEvent.keyDown(sep, { key: 'End' });
    expect(onChange).toHaveBeenLastCalledWith(400);
  });

  it('does not emit when already at the bound', () => {
    const { sep, onChange, onCommit } = setup({ value: 400 });
    fireEvent.keyDown(sep, { key: 'ArrowRight' });
    expect(onChange).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('clamps big steps to the bounds', () => {
    const { sep, onChange } = setup({ value: 380 });
    fireEvent.keyDown(sep, { key: 'ArrowRight', shiftKey: true });
    expect(onChange).toHaveBeenLastCalledWith(400);
  });

  it('horizontal uses Up/Down only', () => {
    const { sep, onChange } = setup({ orientation: 'horizontal' });
    fireEvent.keyDown(sep, { key: 'ArrowRight' });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.keyDown(sep, { key: 'ArrowDown' });
    expect(onChange).toHaveBeenLastCalledWith(310);
    expect(sep).toHaveAttribute('aria-orientation', 'horizontal');
  });

  it('vertical ignores Up/Down', () => {
    const { sep, onChange } = setup();
    fireEvent.keyDown(sep, { key: 'ArrowDown' });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('inverts horizontal axis in RTL', () => {
    const real = window.getComputedStyle;
    vi.spyOn(window, 'getComputedStyle').mockImplementation(
      (el, p) => ({ ...real(el, p), direction: 'rtl' }) as CSSStyleDeclaration,
    );
    const { sep, onChange } = setup();
    fireEvent.keyDown(sep, { key: 'ArrowRight' });
    expect(onChange).toHaveBeenLastCalledWith(290);
    fireEvent.pointerDown(sep, { clientX: 100, pointerId: 1 });
    fireEvent.pointerMove(sep, { clientX: 130, pointerId: 1 });
    expect(onChange).toHaveBeenLastCalledWith(270);
  });

  it('drags by pointer delta / pxPerUnit and commits on up', () => {
    const { sep, onChange, onCommit } = setup();
    fireEvent.pointerDown(sep, { clientX: 100, pointerId: 1 });
    fireEvent.pointerMove(sep, { clientX: 130, pointerId: 1 });
    expect(onChange).toHaveBeenLastCalledWith(330);
    fireEvent.pointerMove(sep, { clientX: 500, pointerId: 1 });
    expect(onChange).toHaveBeenLastCalledWith(400);
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.pointerUp(sep, { clientX: 500, pointerId: 1 });
    expect(onCommit).toHaveBeenCalledWith(400);
  });

  it('scales drag by pxPerUnit and direction', () => {
    const { sep, onChange } = setup({
      value: 0.5,
      min: 0.2,
      max: 0.8,
      pxPerUnit: 1000,
      direction: -1,
    });
    fireEvent.pointerDown(sep, { clientX: 0, pointerId: 1 });
    fireEvent.pointerMove(sep, { clientX: 100, pointerId: 1 });
    expect(onChange.mock.calls.at(-1)![0]).toBeCloseTo(0.4);
  });

  it('click without movement emits nothing but onEnd', () => {
    const onEnd = vi.fn();
    const { sep, onChange, onCommit } = setup({ onEnd });
    fireEvent.pointerDown(sep, { clientX: 100, pointerId: 1 });
    fireEvent.pointerUp(sep, { clientX: 100, pointerId: 1 });
    expect(onChange).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
    expect(onEnd).toHaveBeenCalledOnce();
  });

  it('ignores keys with Ctrl/Alt/Meta', () => {
    const { sep, onChange } = setup();
    fireEvent.keyDown(sep, { key: 'ArrowRight', altKey: true });
    fireEvent.keyDown(sep, { key: 'ArrowRight', ctrlKey: true });
    fireEvent.keyDown(sep, { key: 'ArrowRight', metaKey: true });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('ignores pointer moves without a drag', () => {
    const { sep, onChange } = setup();
    fireEvent.pointerMove(sep, { clientX: 130, pointerId: 1 });
    expect(onChange).not.toHaveBeenCalled();
  });

  // DS-121: no programmatic focus on pointerdown, so Chrome doesn't carry
  // keyboard modality into the drag and paint a :focus-visible ring. (A real
  // mouse press may still focus it natively; the Playwright spec checks the ring.)
  it('a pointer drag does not focus the splitter programmatically', () => {
    const { sep } = setup();
    const other = document.createElement('button');
    document.body.append(other);
    other.focus();
    fireEvent.pointerDown(sep, { button: 0, clientX: 100, pointerId: 1 });
    fireEvent.pointerMove(sep, { clientX: 120, pointerId: 1 });
    fireEvent.pointerUp(sep, { clientX: 120, pointerId: 1 });
    expect(other).toHaveFocus();
    other.remove();
  });

  it('a keyboard-focused splitter stays focused through a drag', () => {
    const { sep, onChange } = setup();
    sep.focus();
    fireEvent.pointerDown(sep, { button: 0, clientX: 100, pointerId: 1 });
    fireEvent.pointerMove(sep, { clientX: 120, pointerId: 1 });
    fireEvent.pointerUp(sep, { clientX: 120, pointerId: 1 });
    expect(onChange).toHaveBeenLastCalledWith(320);
    expect(sep).toHaveFocus();
  });
});
