import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider } from '../../i18n';
import { RichText } from './RichText';
import { renderDoc } from './engine/renderDoc';
import { embedProviders } from './engine/embedProviders';
import type { Block, RichDoc } from './engine/model';

const doc = (b: Partial<Block>): RichDoc => ({
  blocks: [{ id: 'b', inlines: [{ text: '', marks: [] }], ...b } as Block],
});
const view = (b: Partial<Block>, props: Partial<Parameters<typeof RichText>[0]> = {}) =>
  render(
    <I18nProvider locale="en">
      <RichText value={doc(b)} {...props} />
    </I18nProvider>,
  );
const card: Partial<Block> = {
  type: 'linkCard',
  href: 'https://example.com/a',
  title: 'Title',
  siteName: 'Site',
  description: 'Desc text',
  image: 'https://example.com/i.png',
};
const YT = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const yt: Partial<Block> = { type: 'embed', provider: 'youtube', href: YT, aspectRatio: 2 };
const embeds = { providers: [embedProviders.youtube] };

describe('link card', () => {
  it('is one safe link named title + site', () => {
    const { container } = view(card);
    expect(screen.getAllByRole('link')).toHaveLength(1);
    const a = screen.getByRole('link', { name: /Site.*Title/ });
    expect(a).toHaveAttribute('target', '_blank');
    expect(a.getAttribute('rel')).toMatch(/noopener/);
    expect(a.getAttribute('rel')).toMatch(/noreferrer/);
    expect(screen.getByText('Desc text')).toBeInTheDocument();
    const img = container.querySelector('img')!;
    expect(img).toHaveAttribute('alt', '');
    expect(img).toHaveAttribute('loading', 'lazy');
  });
  it('describes the link with the description', () => {
    view(card);
    const a = screen.getByRole('link');
    expect(document.getElementById(a.getAttribute('aria-describedby')!)).toHaveTextContent(
      'Desc text',
    );
  });
  it('when editable: no navigation on click and no tab stop', () => {
    render(<I18nProvider locale="en">{renderDoc(doc(card), { editable: true })}</I18nProvider>);
    const a = screen.getByRole('link');
    expect(fireEvent.click(a)).toBe(false);
    expect(a).toHaveAttribute('tabindex', '-1');
  });
  it('resets the failed image when src changes', () => {
    const { container, rerender } = view(card);
    fireEvent.error(container.querySelector('img')!);
    rerender(
      <I18nProvider locale="en">
        <RichText value={doc({ ...card, image: 'https://example.com/j.png' })} />
      </I18nProvider>,
    );
    expect(container.querySelector('img')).not.toBeNull();
  });
  it('drops the image when it fails to load', () => {
    const { container } = view(card);
    fireEvent.error(container.querySelector('img')!);
    expect(container.querySelector('img')).toBeNull();
  });
  it('renders no img for an unsafe stored image', () => {
    const { container } = view({ ...card, image: 'javascript:x' });
    expect(container.querySelector('img')).toBeNull();
  });
  it('renders text, not a link, for an unsafe href', () => {
    view({ ...card, href: 'javascript:alert(1)' });
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('Title')).toBeInTheDocument();
  });
  it('substitutes via renderLink', () => {
    view(card, { renderLink: ({ href }) => <b>chip {href}</b> });
    expect(screen.getByText(/chip https:\/\/example.com\/a/)).toBeInTheDocument();
  });
});

describe('embed', () => {
  it('renders a sandboxed lazy iframe', () => {
    const { container } = view(yt, { embeds });
    const f = container.querySelector('iframe')!;
    expect(f).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
    expect(f).toHaveAttribute('sandbox', embedProviders.youtube.sandbox);
    expect(f).toHaveAttribute('allow', embedProviders.youtube.allow);
    expect(f).toHaveAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    expect(f).toHaveAttribute('loading', 'lazy');
    expect(f).toHaveAttribute('title', `YouTube: ${YT}`);
    expect((f.parentElement as HTMLElement).style.getPropertyValue('--rich-text-embed-ratio')).toBe(
      '2',
    );
  });
  it('uses the block title and clamps the ratio', () => {
    const { container } = view({ ...yt, title: 'Demo', aspectRatio: 100 }, { embeds });
    const f = container.querySelector('iframe')!;
    expect(f).toHaveAttribute('title', 'Demo');
    expect((f.parentElement as HTMLElement).style.getPropertyValue('--rich-text-embed-ratio')).toBe(
      '4',
    );
  });
  it('is a plain link without embeds or on a non-matching href', () => {
    const a = view(yt);
    expect(a.container.querySelector('iframe')).toBeNull();
    expect(screen.getByRole('link')).toHaveAttribute('href', YT);
    a.unmount();
    const b = view({ ...yt, href: 'https://example.com/x' }, { embeds });
    expect(b.container.querySelector('iframe')).toBeNull();
    expect(screen.getByRole('link')).toBeInTheDocument();
  });
  it('privacy mode loads the iframe only after a click', () => {
    const { container } = view(yt, { embeds: { ...embeds, privacy: true } });
    expect(container.querySelector('iframe')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Load YouTube content/ }));
    const f = container.querySelector('iframe');
    expect(f).not.toBeNull();
    expect(f).toHaveFocus();
  });
  it('privacy consent does not carry over to a new href on the same block', () => {
    const privacy = { embeds: { ...embeds, privacy: true } };
    const { container, rerender } = view(yt, privacy);
    fireEvent.click(screen.getByRole('button', { name: /^Load YouTube content/ }));
    expect(container.querySelector('iframe')).not.toBeNull();
    rerender(
      <I18nProvider locale="en">
        <RichText value={doc({ ...yt, href: 'https://youtu.be/aaaaaaaaaaa' })} {...privacy} />
      </I18nProvider>,
    );
    expect(container.querySelector('iframe')).toBeNull();
  });
  it('each privacy button names its embed and is described by the note', () => {
    const privacy = { embeds: { ...embeds, privacy: true } };
    view({ ...yt, title: 'Demo' }, privacy);
    expect(
      screen.getByRole('button', { name: 'Load YouTube content — Demo' }),
    ).toHaveAccessibleDescription('Loads content from a third-party site.');
    cleanup();
    view(yt, privacy);
    expect(
      screen.getByRole('button', { name: 'Load YouTube content — www.youtube.com' }),
    ).toBeInTheDocument();
  });
  it('the editable fallback link: no navigation on click and no tab stop', () => {
    render(
      <I18nProvider locale="en">
        {renderDoc(doc({ type: 'embed', provider: 'youtube', href: YT }), { editable: true })}
      </I18nProvider>,
    );
    const a = screen.getByRole('link');
    expect(fireEvent.click(a)).toBe(false);
    expect(a).toHaveAttribute('tabindex', '-1');
  });
  it('renders no iframe for an unsafe href', () => {
    const { container } = view({ ...yt, href: 'javascript:alert(1)' }, { embeds });
    expect(container.querySelector('iframe')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });
  it('applies the stored width inline, not via the stylesheet', () => {
    const { container } = view({ ...yt, width: 320 }, { embeds });
    expect((container.querySelector('iframe')!.parentElement as HTMLElement).style.width).toBe(
      '320px',
    );
  });
});
