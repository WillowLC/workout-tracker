// The public web pages App Store Connect asks for: a support page and the
// privacy policy (plus the terms and the health and safety notice), built from
// the same texts the app shows (src/legal/documents.ts), so they never differ.
// Self-contained HTML, no scripts, no trackers; host the folder anywhere static.
// Run: npm run legal:site   Output: store-assets/site/ (git-ignored).
import { mkdirSync, writeFileSync } from 'node:fs';
import { COPYRIGHT_LINE, LEGAL_DOC_IDS, LEGAL_UPDATED, legalDocuments, type Block } from '../src/legal/documents';
import { SUPPORT_EMAIL } from '../src/lib/errorLog';

const OUT = 'store-assets/site';
const docs = legalDocuments(SUPPORT_EMAIL);

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const block = (b: Block) => (typeof b === 'string' ? `<p>${esc(b)}</p>` : `<ul>${b.list.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`);

const CSS = `:root{color-scheme:light dark;--bg:#f4f3f1;--card:#fff;--ink:#17181a;--muted:#5f6166;--line:#e3e2df;--accent:#a04304}
@media (prefers-color-scheme:dark){:root{--bg:#141517;--card:#1c1b19;--ink:#f3f0ea;--muted:#a8a299;--line:#2e2c29;--accent:#ff8a3d}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 -apple-system,BlinkMacSystemFont,system-ui,sans-serif}
main{max-width:720px;margin:0 auto;padding:32px 16px 64px}h1{font-size:30px;line-height:1.15;margin:0 0 12px}h2{font-size:19px;margin:32px 0 6px}
p,li{color:var(--ink)}ul{padding-left:20px}a{color:var(--accent)}nav{display:flex;flex-wrap:wrap;gap:6px 16px;margin:0 0 28px;font-weight:600;font-size:15px}
.muted{color:var(--muted);font-size:14px}.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px 18px;margin:16px 0}footer{margin-top:40px}`;

const NAV = `<nav><a href="index.html">Support</a>${LEGAL_DOC_IDS.map((id) => `<a href="${id}.html">${esc(docs[id].title)}</a>`).join('')}</nav>`;

function page(file: string, title: string, body: string) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`
    + `<title>${esc(title)} - Jim</title><meta name="robots" content="noai,noimageai"><style>${CSS}</style></head>`
    + `<body><main>${NAV}${body}<footer class="muted">${esc(COPYRIGHT_LINE)}</footer></main></body></html>\n`;
  writeFileSync(`${OUT}/${file}`, html);
}

mkdirSync(OUT, { recursive: true });

for (const id of LEGAL_DOC_IDS) {
  const d = docs[id];
  page(`${id}.html`, d.title, `<h1>${esc(d.title)}</h1><p>${esc(d.intro)}</p>`
    + d.sections.map((s) => `<h2>${esc(s.heading)}</h2>${s.body.map(block).join('')}`).join('')
    + `<p class="muted">Last updated ${esc(LEGAL_UPDATED)}.</p>`);
}

const contact = SUPPORT_EMAIL
  ? `<p>Email <a href="mailto:${esc(SUPPORT_EMAIL)}">${esc(SUPPORT_EMAIL)}</a>. Replies usually within a few days.</p>`
  : '<p>In Jim, open Settings, About Jim, Report a problem. You can check the report before choosing how to send it.</p>';

const FAQ: [string, string][] = [
  ['Where is my data?', 'Only on your iPhone. Jim has no account and no server, so the developer cannot see your workouts, and cannot restore them either.'],
  ['How do I back up?', 'Jim keeps a backup of the last 7 days on your iPhone (Files app, On My iPhone, Jim). For a copy that survives losing the phone, open Settings, Data, Export JSON backup and save it to iCloud Drive.'],
  ['How do I move to a new phone?', 'On the old phone, export a JSON backup to iCloud Drive. On the new phone, install Jim, open Settings, Data, Import JSON backup and choose that file. Restoring the whole phone from an iCloud or computer backup also brings Jim’s data along.'],
  ['Can I get my workouts into a spreadsheet?', 'Yes: Settings, Data, Export CSV. It has one row per set, in the same column order as other popular workout apps.'],
  ['How do I delete my data?', 'Settings, Reset all data deletes everything, including the automatic backups. Deleting the app does the same.'],
  ['The rest timer doesn’t alert me when the phone is locked.', 'Allow notifications for Jim in the iPhone Settings app, under Notifications, Jim.'],
];

page('index.html', 'Support', `<h1>Jim support</h1><p>Jim is a workout log for iPhone that keeps everything on your device: no account, no ads, no tracking.</p>`
  + `<div class="card"><h2 style="margin-top:0">Get help</h2>${contact}</div>`
  + FAQ.map(([q, a]) => `<h2>${esc(q)}</h2><p>${esc(a)}</p>`).join(''));

console.log(`Wrote ${OUT}/index.html (support), ${LEGAL_DOC_IDS.map((id) => `${id}.html`).join(', ')}`);
