# `<ScreenOnly>` — leaves its children out of print

```tsx
<ScreenOnly>
  <Button onClick={() => window.print()}>Print</Button>
</ScreenOnly>
```

<!-- props:start -->

## Props

<!-- prettier-ignore -->
| Prop | Type | Required | Description |
|---|---|---|---|
| `as` | `'div' \| 'span'` | no | Element to render. `'div'` around buttons, toolbars and other blocks. `'span'` inside text, where a `<div>` is invalid HTML (within a `<Text>` paragraph). Default: `'div'`. |
| …native | | | plus native HTML attributes |

<!-- props:end -->

- On screen it is `display: contents`: no box of its own, so the children stay direct layout items of the surrounding `Cluster`, `Stack` or `PageHeader.Actions`, with the same gaps and wrapping.
- In print it is `display: none`, so the children take no space either.
- With no box, a `className` or `style` that draws one (padding, background, width) has no effect on it. Style the children instead.
- `forwardRef` to the rendered element; spreads `HTMLAttributes<HTMLElement>` last.

**When NOT to use:** around `Rail`, `TopBar`, `Toast`, `ChatLauncher` or `AppLayout`'s chrome, which already stay out of print. To hide something on screen too, use a conditional render. For screen-reader-only text, use `VisuallyHidden`. Not between a `ButtonGroup` and its Buttons, whose joined edges need direct children: wrap the whole group. The same goes for a `Cluster stretchWrapped`, which styles its direct children: wrap each child instead of several at once, or the whole Cluster.

```tsx
<PageHeader>
  <PageHeader.Title>Cutting list</PageHeader.Title>
  <PageHeader.Actions>
    <ScreenOnly>
      <Button variant="secondary">Edit</Button>
      <Button onClick={() => window.print()}>Print</Button>
    </ScreenOnly>
  </PageHeader.Actions>
</PageHeader>
```

What the rest of the library does in print: [Printing](../theming.md#printing).
