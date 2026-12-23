import { describe, it, expect } from 'vitest';
import { sortKey, guideWord, historyOrder } from '../src/lib/sort-words.js';

describe('sort words', () => {
  it('drops leading punctuation, articles and accents', () => {
    expect(sortKey('The Hobbit')).toBe('hobbit');
    expect(sortKey('"A" Is for Alibi')).toBe('a" is for alibi');
    expect(sortKey("'Salem's Lot")).toBe("salem's lot");
    expect(sortKey('...And Then There Were None')).toBe('and then there were none');
    expect(sortKey('Éclair Cookbook')).toBe('eclair cookbook');
    expect(sortKey('1984')).toBe('1984');
  });
  it('gives a guide word that matches the sort', () => {
    expect(guideWord("'Salem's Lot")).toBe("Salem's");
    expect(guideWord('Éclair Cookbook')).toBe('Eclair');
    expect(guideWord('A Wrinkle in Time')).toBe('Wrinkle');
    expect(guideWord('"A" Is for Alibi')).toBe('A');
    expect(guideWord('')).toBe('#');
  });
  it('sorts History by person then title, empty values last', () => {
    const rows = [{ person: 'zed', title: 'B' }, { person: null, title: 'A' }, { person: 'Amy', title: 'The Z' }, { person: 'amy', title: 'C' }];
    expect([...rows].sort(historyOrder('person')).map((r) => r.title)).toEqual(['C', 'The Z', 'B', 'A']);
    expect([...rows].sort(historyOrder('title')).map((r) => r.title)).toEqual(['A', 'B', 'C', 'The Z']);
  });
});
