import { describe, expect, it } from 'vitest';
import { scheduleCandidates, isTimetable, pickLatestSchedule, scheduleFileName, isNewerPeriod, parseLatestJson, shouldOfferUpdate, type WpPost, type LatestSchedule } from '../utils/latestSchedule';

const post = (date: string, title: string, content: string): WpPost => ({
  date, link: `https://www.ceid.upatras.gr/${date}/`, title: { rendered: title }, content: { rendered: content },
});
const posts: WpPost[] = [
  post('2026-11-02T08:00:15', 'Υποβολή αιτήσεων για κατατακτήριες εξετάσεις', '<p><a href="https://www.ceid.upatras.gr/assets/2026/11/aitisi.pdf">αίτηση</a></p>'),
  post('2026-12-17T17:39:57', 'Πρόγραμμα εξετάσεων Ιανουαρίου 2027',
    '<p>Το πρόγραμμα εξετάσεων Ιανουαρίου 2027 έχει αναρτηθεί και είναι διαθέσιμο <a href="https://www.ceid.upatras.gr/assets/2026/12/Exams_Winter_27.pdf">εδώ</a>.</p>'),
  post('2026-06-07T13:10:13', 'Πρόγραμμα Επαναληπτικής Εξεταστικής Σεπτεμβρίου 2026',
    '<a href="https://www.ceid.upatras.gr/wp-content/uploads/2026/06/Exams_Sep_26.pdf">pdf</a>'),
];

describe('pickLatestSchedule', () => {
  it('picks the newest exam-schedule post and its PDF', () => {
    expect(pickLatestSchedule(posts)).toEqual({
      title: 'Πρόγραμμα εξετάσεων Ιανουαρίου 2027',
      postDate: '2026-12-17',
      postUrl: 'https://www.ceid.upatras.gr/2026-12-17T17:39:57/',
      pdfUrl: 'https://www.ceid.upatras.gr/assets/2026/12/Exams_Winter_27.pdf',
    });
  });
  it('also recognises resit ("Επαναληπτικής Εξεταστικής") posts', () => {
    expect(pickLatestSchedule([posts[2]])?.pdfUrl).toBe('https://www.ceid.upatras.gr/wp-content/uploads/2026/06/Exams_Sep_26.pdf');
  });
  it('skips a schedule post without a PDF of the department site', () => {
    expect(pickLatestSchedule([post('2027-01-01T00:00:00', 'Πρόγραμμα εξετάσεων', '<a href="https://evil.example/x.pdf">x</a>')])).toBeNull();
  });
  it('decodes HTML entities in the title', () => {
    expect(pickLatestSchedule([post('2027-01-01T00:00:00', 'Πρόγραμμα εξετάσεων &#8211; Νέα έκδοση &amp; αλλαγές',
      '<a href="https://www.ceid.upatras.gr/assets/2027/01/a.pdf">x</a>')])?.title).toBe('Πρόγραμμα εξετάσεων – Νέα έκδοση & αλλαγές');
  });
});

describe('scheduleFileName', () => {
  it('keeps only safe characters of the PDF name', () => {
    expect(scheduleFileName('https://www.ceid.upatras.gr/assets/2026/12/Exams_Winter_27.pdf')).toBe('Exams_Winter_27.pdf');
    expect(scheduleFileName('https://www.ceid.upatras.gr/assets/2026/12/%CE%A0%CF%81%CF%8C%CE%B3%CF%81%CE%B1%CE%BC%CE%BC%CE%B1.pdf')).toBe('schedule.pdf');
  });
});

describe('isNewerPeriod', () => {
  it('is true when the saved exams all end before the published schedule starts', () => {
    expect(isNewerPeriod(['2026-02-13', '2026-01-19'], '2027-01-18')).toBe(true);
    expect(isNewerPeriod(['2027-01-20'], '2027-01-18')).toBe(false);
    expect(isNewerPeriod([], '2027-01-18')).toBe(false);
  });
});

const latest: LatestSchedule = {
  title: 'Πρόγραμμα εξετάσεων Ιανουαρίου 2027', postDate: '2026-12-17', postUrl: 'u', pdfUrl: 'p',
  file: 'Exams_Winter_27.pdf', sha256: 'abc', examCount: 89, firstDate: '2027-01-18', lastDate: '2027-02-12',
};

describe('parseLatestJson', () => {
  it('accepts a valid manifest', () => {
    expect(parseLatestJson(JSON.parse(JSON.stringify(latest)))).toEqual(latest);
  });
  it('rejects missing fields, unsafe file names and non-objects', () => {
    expect(parseLatestJson({ ...latest, sha256: undefined })).toBeNull();
    expect(parseLatestJson({ ...latest, file: '../x.pdf' })).toBeNull();
    expect(parseLatestJson('oops')).toBeNull();
    expect(parseLatestJson(null)).toBeNull();
  });
});

describe('shouldOfferUpdate', () => {
  it('offers a newer version of the PDF the student loaded', () => {
    expect(shouldOfferUpdate(latest, 'old-sha', ['2027-01-20'])).toBe(true);
  });
  it('does not offer a published schedule of an earlier period than the loaded one', () => {
    expect(shouldOfferUpdate(latest, 'other-sha', ['2027-06-10', '2027-06-20'])).toBe(false);
  });
  it('stays quiet when the student already has this PDF', () => {
    expect(shouldOfferUpdate(latest, 'abc', ['2027-01-20'])).toBe(false);
  });
  it('without a known PDF, offers only a later exam period', () => {
    expect(shouldOfferUpdate(latest, null, ['2026-02-10'])).toBe(true);
    expect(shouldOfferUpdate(latest, null, ['2027-01-20'])).toBe(false);
  });
  it('offers nothing without saved exams or a manifest', () => {
    expect(shouldOfferUpdate(latest, 'old', [])).toBe(false);
    expect(shouldOfferUpdate(null, 'old', ['2027-01-20'])).toBe(false);
  });
});

describe('scheduleCandidates', () => {
  const more: WpPost[] = [
    ...posts,
    post('2027-01-05T10:00:00', 'Πρόγραμμα εξετάσεων κατατακτηρίων 2027', '<a href="https://www.ceid.upatras.gr/assets/2027/01/katataktiries.pdf">pdf</a>'),
    post('2027-01-04T10:00:00', 'Πρόγραμμα εξετάσεων ΔΠΜΣ', '<a href="https://www.ceid.upatras.gr/assets/2027/01/dpms.pdf">pdf</a>'),
    post('2027-01-03T10:00:00', 'Πρόγραμμα εξετάσεων Ιανουαρίου 2027 – νέα έκδοση',
      '<a href="https://www.ceid.upatras.gr/assets/2027/01/Exams_Winter_27.pdf">αρχική</a> <a href="https://www.ceid.upatras.gr/assets/2027/01/Exams_Winter_27_v2.pdf">νέα έκδοση</a>'),
  ];
  it('lists every undergraduate exam-schedule post, newest first, skipping transfer and postgraduate exams', () => {
    expect(scheduleCandidates(more).map(c => c.title)).toEqual([
      'Πρόγραμμα εξετάσεων Ιανουαρίου 2027 – νέα έκδοση',
      'Πρόγραμμα εξετάσεων Ιανουαρίου 2027',
      'Πρόγραμμα Επαναληπτικής Εξεταστικής Σεπτεμβρίου 2026',
    ]);
  });
  it('tries the last PDF link of a post first (a new version is added below the old one)', () => {
    expect(scheduleCandidates(more)[0].pdfUrls).toEqual([
      'https://www.ceid.upatras.gr/assets/2027/01/Exams_Winter_27_v2.pdf',
      'https://www.ceid.upatras.gr/assets/2027/01/Exams_Winter_27.pdf',
    ]);
  });
});

describe('isTimetable', () => {
  const e = (fromAnnouncement = false) => ({ fromAnnouncement });
  it('needs at least 20 exams from the timetable itself', () => {
    expect(isTimetable(Array.from({ length: 20 }, () => e()))).toBe(true);
    expect(isTimetable([...Array.from({ length: 19 }, () => e()), e(true), e(true)])).toBe(false);
  });
});
