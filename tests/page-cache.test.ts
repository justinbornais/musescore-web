import { expect, it } from 'vitest';
import { PageCache } from '../src/app/PageCache';

it('keeps recently shown pages and evicts by count and UTF-16 size', () => {
  const cache = new PageCache();
  for (const page of [1, 2, 3]) cache.set(page, String(page));
  expect(cache.get(1)).toBe('1');
  cache.set(4, '4');
  expect(cache.get(2)).toBeUndefined();
  cache.set(5, 'x'.repeat(2 * 1024 * 1024));
  expect(cache.get(1)).toBeUndefined();
  expect(cache.get(5)).toBeDefined();
  cache.set(6, 'x'.repeat(2 * 1024 * 1024 + 1));
  expect(cache.get(6)).toBeUndefined();
  cache.clear();
  expect(cache.get(5)).toBeUndefined();
});
