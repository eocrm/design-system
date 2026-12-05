import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// DS-125: no layout in tests, so pin the stylesheet contract — the root sizes
// its own box (Hard rule 4) and never overrides the parent's cross-axis
// alignment, so a centred Cluster / Stack centres the group.
const scss = readFileSync(resolve(__dirname, 'ButtonGroup.module.scss'), 'utf8');

describe('ButtonGroup root placement (DS-125)', () => {
  it('sets no align-self, so the parent alignment wins', () => {
    expect(scss).not.toMatch(/^\s*align-self:/m);
  });

  it('shrinks to its own content on a single-class selector a consumer can override', () => {
    expect(scss).toMatch(/^\.group \{\s*width:\s*fit-content;\s*\}/m);
  });
});
