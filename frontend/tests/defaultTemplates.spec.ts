import { expect, test } from '@playwright/test';
import { defaultTemplates } from '../src/defaultTemplates';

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
