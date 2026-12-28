import { createRef } from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { compileString } from 'sass';
import { ScreenOnly } from './ScreenOnly';

describe('<ScreenOnly>', () => {
  it('renders a div by default, a span with as="span"', () => {
    const { rerender } = render(<ScreenOnly>x</ScreenOnly>);
    expect(screen.getByText('x').tagName).toBe('DIV');
    rerender(<ScreenOnly as="span">x</ScreenOnly>);
    expect(screen.getByText('x').tagName).toBe('SPAN');
  });

  it('forwards ref, merges className, spreads props', () => {
    const ref = createRef<HTMLElement>();
    render(
      <ScreenOnly ref={ref} className="extra" data-x="1">
        x
      </ScreenOnly>,
    );
    const el = screen.getByText('x');
    expect(ref.current).toBe(el);
    expect(el).toHaveClass('extra');
    expect(el.className.split(' ').length).toBeGreaterThan(1);
    expect(el).toHaveAttribute('data-x', '1');
  });

  // Real print output is covered by tests/print.spec.ts; jsdom has no print media.
  it('has no box on screen and is hidden in print', () => {
    const css = compileString(
      readFileSync(resolve(__dirname, 'ScreenOnly.module.scss'), 'utf8'),
    ).css;
    expect(css).toMatch(/^\.root \{\s*display: contents;/m);
    expect(css).toMatch(/@media print \{\s*\.root \{\s*display: none !important;/);
  });
});
