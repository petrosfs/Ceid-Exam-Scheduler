import { describe, expect, it } from 'vitest';
import { ROOMS, findRoom, mapsUrl } from '../data/rooms';

describe('room locations', () => {
  it('finds CEID rooms with their building and floor', () => {
    expect(findRoom('Γ')).toMatchObject({ building: 'Κτίριο Μηχανικών Η/Υ & Πληροφορικής', floor: 'Ισόγειο' });
    expect(findRoom('Β')?.floor).toBe('Υπόγειο');
  });
  it('accepts Latin look-alike letters in the code', () => {
    expect(findRoom('B')?.code).toBe('Β');
    expect(findRoom('E1')?.code).toBe('Ε1');
  });
  it('has no entry for rooms without an official source', () => {
    expect(findRoom('ΣΧ')).toBeUndefined();
  });
  it('gives every entry an official source and valid coordinates when it has them', () => {
    for (const r of ROOMS) {
      expect(r.source).toMatch(/^https:\/\/(my\.upatras\.gr|www\.ceid\.upatras\.gr)\//);
      if (r.lat !== undefined) {
        expect(r.lat).toBeGreaterThan(38.28); expect(r.lat).toBeLessThan(38.30);
        expect(r.lng).toBeGreaterThan(21.78); expect(r.lng).toBeLessThan(21.80);
      }
    }
  });
  it('builds a Google Maps link from the coordinates', () => {
    expect(mapsUrl(findRoom('ΠΑΜ17')!)).toBe('https://www.google.com/maps/search/?api=1&query=38.287629,21.783357');
  });
});
