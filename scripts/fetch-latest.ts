// Run daily by .github/workflows/check-schedule.yml: finds the newest exam schedule on ceid.upatras.gr,
// checks that the app can read it, and copies it to public/schedules/ (with latest.json) when it changed.
// Usage: npm run fetch-latest            (CEID_SITE=http://localhost:8000 for a local test)
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { extractPages } from '../utils/pdfExtract';
import { parseSchedule } from '../utils/scheduleParser';
import { scheduleCandidates, isTimetable, scheduleFileName, type LatestSchedule, type WpPost } from '../utils/latestSchedule';

const site = (process.env.CEID_SITE || 'https://www.ceid.upatras.gr').replace(/\/$/, '');
const outDir = path.resolve(process.cwd(), 'public/schedules');
const fields = '_fields=date,link,title,content';

async function getJson(url: string): Promise<WpPost[]> {
  const res = await fetch(url, { headers: { 'User-Agent': 'ceid-exam-scheduler (github.com/petrosfs/Ceid-Exam-Scheduler)' } });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json() as Promise<WpPost[]>;
}

const posts = [
  ...await getJson(`${site}/wp-json/wp/v2/posts?per_page=50&${fields}`),
  ...await getJson(`${site}/wp-json/wp/v2/posts?search=${encodeURIComponent('εξετάσεων')}&per_page=20&${fields}`),
];
const toLocal = (url: string) =>
  // In a local test the PDF links point to the real site; fetch them from the test server instead.
  site === 'https://www.ceid.upatras.gr' ? url : url.replace(/^https:\/\/(www\.)?ceid\.upatras\.gr/, site);

const manifestPath = path.join(outDir, 'latest.json');
const current: Partial<LatestSchedule> = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : {};

// Newest post first, last link of a post first; the first PDF that is a real timetable wins.
let found: { title: string; postDate: string; postUrl: string; pdfUrl: string; buf: Buffer; sha256: string; dates: string[]; examCount: number } | null = null;
search: for (const c of scheduleCandidates(posts)) {
  for (const pdfUrl of c.pdfUrls) {
    try {
      const res = await fetch(toLocal(pdfUrl));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.subarray(0, 5).toString() !== '%PDF-') throw new Error('not a PDF');
      const sha256 = createHash('sha256').update(buf).digest('hex');
      if (current.sha256 === sha256 && current.title === c.title) {
        console.log(`Unchanged: ${c.title}`);
        process.exit(0);
      }
      const pages = await extractPages(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
      const { exams } = parseSchedule(pages);
      if (!isTimetable(exams)) throw new Error(`only ${exams.length} exams, not a timetable`);
      // Dates from the timetable only: announcements can carry a wrong year.
      const dates = exams.filter(e => !e.fromAnnouncement).map(e => e.date).filter(Boolean).sort();
      found = { title: c.title, postDate: c.postDate, postUrl: c.postUrl, pdfUrl, buf, sha256, dates, examCount: exams.length };
      break search;
    } catch (e) {
      console.log(`Skipping ${pdfUrl} (${c.title}): ${(e as Error).message}`);
    }
  }
}
if (!found) {
  console.log('No exam timetable found in the recent posts; leaving the published schedule as it is.');
  process.exit(0);
}
const { buf, sha256, dates } = found;

const file = scheduleFileName(found.pdfUrl);
fs.mkdirSync(outDir, { recursive: true });
for (const f of fs.readdirSync(outDir)) if (f.endsWith('.pdf')) fs.rmSync(path.join(outDir, f));
fs.writeFileSync(path.join(outDir, file), buf);
const manifest: LatestSchedule = {
  title: found.title, postDate: found.postDate, postUrl: found.postUrl, pdfUrl: found.pdfUrl,
  file, sha256, examCount: found.examCount, firstDate: dates[0], lastDate: dates[dates.length - 1],
};
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
console.log(`Updated: ${found.title} (${found.examCount} exams, ${dates[0]} – ${manifest.lastDate})`);
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `title=${found.title}\n`);
