import { describe, expect, it } from 'vitest';
import { formatPartList, nextUndonePart, skippedParts } from './remainingParts';

describe('skippedParts', () => {
  it('lists the earlier parts that are not completed', () => {
    expect(skippedParts([1, 4], 5)).toEqual([2, 3]);
  });

  it('is empty when everything before is done, or there is nothing before', () => {
    expect(skippedParts([1, 2, 3], 4)).toEqual([]);
    expect(skippedParts([], 1)).toEqual([]);
  });

  it('does not count the part itself or later ones', () => {
    expect(skippedParts([], 3)).toEqual([1, 2]);
    expect(skippedParts([5], 3)).toEqual([1, 2]);
  });

  it('copes with missing data', () => {
    expect(skippedParts(null, 3)).toEqual([1, 2]);
    expect(skippedParts(undefined, 0)).toEqual([]);
  });
});

describe('nextUndonePart', () => {
  it('finds the first part after this one that is not done', () => {
    expect(nextUndonePart([1, 4, 5], 4, 6)).toBe(6);
    expect(nextUndonePart([4], 4, 6)).toBe(5);
  });

  it('is null at the end of the story', () => {
    expect(nextUndonePart([1, 2], 2, 2)).toBeNull();
    expect(nextUndonePart([3], 2, 3)).toBeNull();
  });
});

describe('formatPartList', () => {
  it('joins with the language\'s own "and"', () => {
    expect(formatPartList([2, 3], 'ru')).toBe('2 и 3');
    expect(formatPartList([2, 3], 'en')).toBe('2 and 3');
    expect(formatPartList([2], 'ru-RU')).toBe('2');
  });
});
