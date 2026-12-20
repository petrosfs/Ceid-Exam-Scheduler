// The latest exam schedule published on the department site (ceid.upatras.gr, a WordPress site).
// A daily GitHub Action (scripts/fetch-latest.ts) copies it to public/schedules/ so the app can offer it
// without the student downloading and uploading the PDF; browsers cannot read ceid.upatras.gr directly (CORS).

export interface WpPost { date: string; link: string; title: { rendered: string }; content: { rendered: string } }

/** public/schedules/latest.json */
export interface LatestSchedule {
  title: string;
  postDate: string;   // YYYY-MM-DD
  postUrl: string;
  pdfUrl: string;     // original PDF on ceid.upatras.gr
  file: string;       // copy next to latest.json
  sha256: string;
  examCount: number;
  firstDate: string;  // first exam date, YYYY-MM-DD
  lastDate: string;
}

const TITLE = /πρόγραμμα\s+(?:εξετάσ|εξεταστικ|επαναληπτικ)/iu;
// Exam schedules that are not the undergraduate exam period.
const NOT_UNDERGRAD = /κατατακτ|μεταπτυχ|Δ?ΠΜΣ|διδακτορ/iu;
const PDFS = /href="(https:\/\/(?:www\.)?ceid\.upatras\.gr\/(?:assets|wp-content\/uploads)\/[^"]+?\.pdf)"/giu;

export interface ScheduleCandidate { title: string; postDate: string; postUrl: string; pdfUrls: string[] }

export function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

/**
 * Undergraduate exam-schedule posts that link PDFs on the department site, newest first. A post's links are listed
 * last first, since a corrected version is usually added below the original.
 */
export function scheduleCandidates(posts: WpPost[]): ScheduleCandidate[] {
  const seen = new Set<string>();
  return posts
    .filter(p => !seen.has(p.link) && seen.add(p.link))
    .map(p => ({
      title: decodeEntities(p.title.rendered).replace(/\s+/g, ' ').trim(),
      postDate: p.date.slice(0, 10),
      postUrl: p.link,
      date: p.date,
      pdfUrls: [...new Set([...p.content.rendered.matchAll(PDFS)].map(m => decodeEntities(m[1])))].reverse(),
    }))
    .filter(c => TITLE.test(c.title) && !NOT_UNDERGRAD.test(c.title) && c.pdfUrls.length)
    .sort((a, b) => b.date.localeCompare(a.date))
    .map(({ date: _date, ...c }) => c);
}

/** The newest candidate with its preferred PDF. */
export function pickLatestSchedule(posts: WpPost[]): Pick<LatestSchedule, 'title' | 'postDate' | 'postUrl' | 'pdfUrl'> | null {
  const c = scheduleCandidates(posts)[0];
  return c ? { title: c.title, postDate: c.postDate, postUrl: c.postUrl, pdfUrl: c.pdfUrls[0] } : null;
}

/** A real exam timetable has many exams in the grid itself (not only from its announcements). */
export const isTimetable = (exams: { fromAnnouncement?: boolean }[]): boolean =>
  exams.filter(e => !e.fromAnnouncement).length >= 20;

/** A safe file name for the local copy ("Exams_Winter_27.pdf"); names with other characters become "schedule.pdf". */
export function scheduleFileName(pdfUrl: string): string {
  const base = decodeURIComponent(pdfUrl.split('/').pop() || '');
  return /^[A-Za-z0-9._-]+\.pdf$/i.test(base) ? base : 'schedule.pdf';
}

/** True when the saved exams all happen before the published schedule starts (it is a later exam period). */
export function isNewerPeriod(savedDates: string[], firstDate: string): boolean {
  const dates = savedDates.filter(Boolean);
  return dates.length > 0 && dates.every(d => d < firstDate);
}

const STRING_FIELDS = ['title', 'postDate', 'postUrl', 'pdfUrl', 'file', 'sha256', 'firstDate', 'lastDate'] as const;

/** Validates public/schedules/latest.json; null when it is missing fields or names an unsafe file. */
export function parseLatestJson(raw: unknown): LatestSchedule | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!STRING_FIELDS.every(k => typeof r[k] === 'string' && r[k])) return null;
  if (!/^[A-Za-z0-9._-]+\.pdf$/i.test(r.file as string)) return null;
  const pick = Object.fromEntries(STRING_FIELDS.map(k => [k, r[k]])) as Omit<LatestSchedule, 'examCount'>;
  return { ...pick, examCount: Number(r.examCount) || 0 };
}

/**
 * Whether to tell a student with saved exams that a newer schedule is published:
 * a different version of the PDF they loaded, or (if we don't know which PDF they loaded) a later exam period.
 */
export function shouldOfferUpdate(latest: LatestSchedule | null, loadedSha: string | null, savedDates: string[]): boolean {
  const dates = savedDates.filter(Boolean).sort();
  if (!latest || !dates.length) return false;
  // A published schedule that ends before the loaded exams start is an earlier period, not an update.
  if (latest.lastDate < dates[0]) return false;
  if (loadedSha) return loadedSha !== latest.sha256;
  return isNewerPeriod(savedDates, latest.firstDate);
}

/** SHA-256 of a file as hex, or null where Web Crypto is unavailable. */
export async function sha256Hex(data: ArrayBuffer): Promise<string | null> {
  try {
    const digest = await crypto.subtle.digest('SHA-256', data);
    return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return null;
  }
}
