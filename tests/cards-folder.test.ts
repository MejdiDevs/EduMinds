import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module
import { buildCardsFolder } from '../scripts/cards-lib.mjs';

describe('cards/ folder', () => {
  it('is up to date with the card catalogue (run `npm run cards`)', async () => {
    const files = (await buildCardsFolder()) as Map<string, string>;
    const stale = [...files].filter(([name, content]) => {
      const path = join(__dirname, '..', 'cards', name);
      return !existsSync(path) || readFileSync(path, 'utf8') !== content;
    }).map(([name]) => name);
    expect(stale, 'stale or missing files: run `npm run cards`').toEqual([]);
  }, 60000);
});
