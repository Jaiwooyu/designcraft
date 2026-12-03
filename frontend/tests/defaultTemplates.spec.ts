import { expect, test } from '@playwright/test';
import { defaultTemplates } from '../lib/editorial/defaultTemplates';

test('maps local issue packages to independent numbered page choices', () => {
  const sources = [
    { id: 'first', name: '1867_1면.zip' },
    ...Array.from({ length: 11 }, (_, i) => ({
      id: `spread-${i}`,
      name: `1867_${i * 2 + 2}면,${i * 2 + 3}면.zip`.normalize('NFD'),
    })),
    { id: 'last', name: '1867_24면.zip' },
    { id: 'other', name: 'unrelated.zip' },
  ];
  const options = defaultTemplates(sources);
  expect(options.map((item) => item.page)).toEqual(Array.from({ length: 24 }, (_, i) => i + 1));
  expect(options[1]).toMatchObject({ id: 'spread-0', index: 0, page: 2 });
  expect(options[2]).toMatchObject({ id: 'spread-0', index: 1, page: 3 });
});

test('maps pre-extracted shared pages to page zero inside each IDML', () => {
  const sources = Array.from({ length: 24 }, (_, i) => ({
    id: `page-${i + 1}`,
    name: `1867_${String(i + 1).padStart(2, '0')}.idml`,
  }));
  const options = defaultTemplates(sources);
  expect(options.map((item) => item.page)).toEqual(Array.from({ length: 24 }, (_, i) => i + 1));
  expect(options.every((item) => item.index === 0)).toBe(true);
});

test('groups shared choices by page irrespective of issue number', () => {
  const options = defaultTemplates([
    { id: 'a', name: '1867_23.idml' },
    { id: 'b', name: '2000_23면.zip' },
  ]);
  expect(options.map((p) => p.label)).toEqual(['23면 공용 기본', '23면 공용 기본']);
});
