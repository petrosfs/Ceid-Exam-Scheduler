// Run daily by .github/workflows/check-schedule.yml: finds the newest exam schedule on ceid.upatras.gr,
// checks that the app can read it, and copies it to public/schedules/ (with latest.json) when it changed.
// Usage: npm run fetch-latest            (CEID_SITE=http://localhost:8000 for a local test)
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { extractPages } from '../utils/pdfExtract';
import { parseSchedule } from '../utils/scheduleParser';
import { pickLatestSchedule, scheduleFileName, type LatestSchedule, type WpPost } from '../utils/latestSchedule';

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
const latest = pickLatestSchedule(posts);
if (!latest) {
  console.log('No exam schedule post found.');
  process.exit(0);
}
// In a local test the PDF link points to the real site; fetch it from the test server instead.
const pdfUrl = site === 'https://www.ceid.upatras.gr' ? latest.pdfUrl : latest.pdfUrl.replace(/^https:\/\/(www\.)?ceid\.upatras\.gr/, site);
const res = await fetch(pdfUrl);
if (!res.ok) throw new Error(`${pdfUrl}: HTTP ${res.status}`);
const buf = Buffer.from(await res.arrayBuffer());
if (buf.subarray(0, 5).toString() !== '%PDF-') throw new Error(`${pdfUrl} is not a PDF`);
const sha256 = createHash('sha256').update(buf).digest('hex');

const manifestPath = path.join(outDir, 'latest.json');
const current: Partial<LatestSchedule> = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : {};
if (current.sha256 === sha256 && current.title === latest.title) {
  console.log(`Unchanged: ${latest.title}`);
  process.exit(0);
}

const pages = await extractPages(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
const { exams } = parseSchedule(pages);
if (!exams.length) throw new Error(`The app finds no exams in ${pdfUrl}; not publishing it.`);
// Dates from the timetable only: announcements can carry a wrong year.
const dates = exams.filter(e => !e.fromAnnouncement).map(e => e.date).filter(Boolean).sort();

const file = scheduleFileName(latest.pdfUrl);
fs.mkdirSync(outDir, { recursive: true });
for (const f of fs.readdirSync(outDir)) if (f.endsWith('.pdf')) fs.rmSync(path.join(outDir, f));
fs.writeFileSync(path.join(outDir, file), buf);
const manifest: LatestSchedule = { ...latest, file, sha256, examCount: exams.length, firstDate: dates[0], lastDate: dates[dates.length - 1] };
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
console.log(`Updated: ${latest.title} (${exams.length} exams, ${dates[0]} – ${manifest.lastDate})`);
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `title=${latest.title}\n`);
