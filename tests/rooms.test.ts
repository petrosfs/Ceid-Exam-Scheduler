import { describe, expect, it } from 'vitest';
import { roomParts } from '../utils/schedule';
import { restoreAnnouncements } from '../utils/restore';

const rooms = { 'ΑΦΕ': 'Αμφιθέατρο Φοιτητικής Εστίας', 'ΑΣ': 'Αίθουσα Συνελεύσεων' };

describe('roomParts', () => {
  it('splits a room list and attaches the full names it knows', () => {
    expect(roomParts('ΑΦΕ,Γ, ΑΣ', rooms)).toEqual([
      { code: 'ΑΦΕ', title: 'Αμφιθέατρο Φοιτητικής Εστίας' },
      { code: 'Γ' },
      { code: 'ΑΣ', title: 'Αίθουσα Συνελεύσεων' },
    ]);
  });
  it('returns the room unchanged when it is not a list of codes', () => {
    expect(roomParts('TBA', rooms)).toEqual([{ code: 'TBA' }]);
  });
});

describe('restoreAnnouncements', () => {
  it('keeps valid saved announcements', () => {
    const a = { items: ['x'], rooms, aliases: { E9OE: 'Εισαγωγή' } };
    expect(restoreAnnouncements(a)).toEqual(a);
  });
  it('returns empty announcements for missing or broken data', () => {
    const empty = { items: [], rooms: {}, aliases: {} };
    expect(restoreAnnouncements(null)).toEqual(empty);
    expect(restoreAnnouncements({ items: 'oops', rooms: [1], aliases: 3 })).toEqual(empty);
  });
});
