'use strict';
/**
 * AI Resume Analyzer — index.js backend (Express)
 * Structure:
 *   public/  index.html + styles.css + app.js   (vanilla frontend)
 *   data/    skills.json, coursework.json, markets.json, sessions.json
 *   index.js this backend — run: npm install && node index.js
 * Optional AI: put GROQ_API_KEY in .env (see .env.example).
 * Without a key, the deterministic semantic engine in this file runs.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');

/* tiny .env loader (no dotenv dependency) */
try {
  for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/i);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch {}

const PORT = process.env.PORT || 3000;
const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));

/* ---------------- JSON data (data/ folder) ---------------- */
const readJson = (name, fallback) => {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'data', name), 'utf8')); }
  catch { return fallback; }
};
const SKILLS = readJson('skills.json', {});
const COURSEWORK = readJson('coursework.json', []);
const MARKETS = readJson('markets.json', { us: { label: 'US Tech', maxPages: 1 } });
const SESSIONS_FILE = path.join(__dirname, 'data', 'sessions.json');
const loadSessions = () => readJson('sessions.json', []);
const saveSessions = (rows) => fs.writeFileSync(SESSIONS_FILE, JSON.stringify(rows, null, 2));

/* ---------------- helpers ---------------- */
const clean = (s) => String(s || '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').trim();
const linesOf = (s) => clean(s).split('\n').map((x) => x.trim()).filter(Boolean);
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hasMetric = (t) => /\d|%|users|students|records|seconds|downloads/i.test(t);
const STRONG = ['built','developed','designed','implemented','created','led','optimized','automated','deployed','engineered','launched','reduced','improved','increased','delivered','integrated','analyzed','organized','mentored'];
const WEAK = [/^worked on/i,/^made/i,/^helped/i,/^responsible for/i,/^did/i,/^used/i,/^participated in/i,/^involved in/i];

function extractSkills(text) {
  const t = ' ' + clean(text).toLowerCase() + ' ';
  const out = [];
  for (const [skill, aliases] of Object.entries(SKILLS)) {
    for (const a of [skill.toLowerCase(), ...aliases]) {
      if (new RegExp(`(^|[^a-z0-9+#])${escRe(a)}([^a-z0-9+#]|$)`).test(t)) {
        out.push({ skill, evidence: a, contextual: a !== skill.toLowerCase() });
        break;
      }
    }
  }
  return out;
}
const cvText = (cv) => (cv.blocks || []).map((b) =>
  `${b.title || ''} ${b.text || ''} ${(b.bullets || []).map((x) => x.text).join(' ')}`).join('\n');

/* ---------------- CV parsing -> blocks ---------------- */
const HEADINGS = {
  summary: 'summary', profile: 'summary', objective: 'summary',
  education: 'education', 'relevant coursework': 'education', coursework: 'education',
  skills: 'skills', 'technical skills': 'skills',
  projects: 'projects', 'academic projects': 'projects',
  experience: 'experience', 'work experience': 'experience', internships: 'experience', internship: 'experience',
  certifications: 'certifications', achievements: 'certifications',
  leadership: 'extracurricular', extracurricular: 'extracurricular', volunteering: 'extracurricular',
  links: 'links', contact: 'contact',
};
function bulletObj(id, text) {
  const weak = WEAK.find((r) => r.test(text));
  const metric = hasMetric(text);
  return {
    id, text,
    impact: weak ? 'weak-opener' : metric ? 'ok' : 'no-metric',
    weakOpener: weak ? text.split(/\s+/).slice(0, 2).join(' ') : null,
    hasMetric: metric,
    startsWithAction: STRONG.some((v) => text.toLowerCase().startsWith(v)),
    tech: extractSkills(text).map((s) => s.skill),
    words: text.split(/\s+/).length,
  };
}
function parseCv(raw) {
  const blocks = [];
  let current = null;
  const head = [];
  const push = () => { if (current && (current.text || current.bullets.length || current.title)) blocks.push(current); };
  for (const line of linesOf(raw)) {
    const norm = line.toLowerCase().replace(/[:\-–]+$/, '').trim();
    if (HEADINGS[norm]) {
      push();
      current = { id: 'b' + blocks.length + '-' + HEADINGS[norm], section: HEADINGS[norm], title: '', text: '', bullets: [] };
      continue;
    }
    if (!current) { head.push(line); continue; }
    if (/^[-•*▪]/.test(line) || ['projects', 'experience', 'extracurricular'].includes(current.section)) {
      const text = line.replace(/^[-•*▪]\s*/, '');
      if (text.length > 12) current.bullets.push(bulletObj(`${current.id}-bu${current.bullets.length}`, text));
      else current.text += (current.text ? '\n' : '') + text;
    } else {
      current.text += (current.text ? '\n' : '') + line;
    }
  }
  push();
  if (head.length) {
    blocks.unshift({
      id: 'b-header', section: 'header', title: head[0] || '',
      text: head.slice(1).join('\n'), bullets: [],
    });
  }
  const email = (raw.match(/[\w.+-]+@[\w-]+\.[\w.]+/) || [null])[0];
  const phone = (raw.match(/(\+?\d[\d\s-]{8,}\d)/) || [null])[0];
  const githubUrls = [...new Set((raw.match(/(?:https?:\/\/)?github\.com\/[A-Za-z0-9_.\/-]+/gi) || [])
    .map((u) => u.replace(/[),.]+$/, '')))];
  const words = raw.split(/\s+/).length;
  return {
    blocks,
    meta: {
      sections: [...new Set(blocks.map((b) => b.section))],
      bulletCount: blocks.reduce((n, b) => n + b.bullets.length, 0),
      githubUrls, email, phone,
      hasPhotoHint: /photo|passport/i.test(raw),
      pageEstimate: Math.max(1, Math.round(words / 550)),
    },
  };
}
function atsReport(raw, marketKey) {
  const traps = [];
  const market = MARKETS[marketKey] || MARKETS.us;
  if (!/@/.test(raw)) traps.push({ type: 'error', detail: 'No email detected — ATS may drop the application.' });
  if (!/github|linkedin/i.test(raw)) traps.push({ type: 'warn', detail: 'No GitHub/LinkedIn URL detected as plain text.' });
  if (/[│┃┆┇]|\t{2,}/.test(raw)) traps.push({ type: 'error', detail: 'Column/table characters detected — legacy ATS scrambles multi-column layouts.' });
  if ((raw.match(/[^\x00-\x7F]/g) || []).length > 25) traps.push({ type: 'warn', detail: 'Many icons/symbols — some parsers turn these into garbage tokens.' });
  const longLines = linesOf(raw).filter((l) => l.length > 140).length;
  if (longLines > 3) traps.push({ type: 'warn', detail: `${longLines} very long lines — likely merged columns; split into bullets.` });
  const pages = Math.max(1, Math.round(raw.split(/\s+/).length / 550));
  if (pages > market.maxPages) traps.push({ type: 'error', detail: `~${pages} pages; ${market.label} expects max ${market.maxPages}. ${market.note || ''}` });
  if (marketKey === 'us' && /date of birth|marital|photo|passport/i.test(raw))
    traps.push({ type: 'error', detail: 'US Tech: remove photo / date of birth / marital status.' });
  if (!traps.length) traps.push({ type: 'clean', detail: 'Clean single-column extraction. No parser traps detected.' });
  return { raw: raw.slice(0, 12000), traps };
}

/* ---------------- analysis engine ---------------- */
function analyze(cv, jd, marketKey) {
  const text = cvText(cv);
  const jdSkills = extractSkills(jd);
  const cvSkills = extractSkills(text);
  const cvSet = new Set(cvSkills.map((s) => s.skill));
  const matched = jdSkills.filter((s) => cvSet.has(s.skill));
  const missing = jdSkills.filter((s) => !cvSet.has(s.skill)).map((s) => s.skill);
  const bullets = [];
  for (const b of cv.blocks || [])
    if (['projects', 'experience', 'extracurricular'].includes(b.section))
      for (const bu of b.bullets || []) bullets.push({ ...bu, section: b.section, blockId: b.id });
  const metricCount = bullets.filter((b) => hasMetric(b.text)).length;
  const hasSection = (re) => (cv.blocks || []).some((b) => re.test(b.section));
  const ats = atsReport(text, marketKey);

  const breakdown = [
    { label: 'Skill match (semantic)', max: 35, score: jdSkills.length ? Math.round(35 * matched.length / jdSkills.length) : 18, detail: `${matched.length}/${jdSkills.length || 0} JD skills evidenced` },
    { label: 'Project impact & depth', max: 25, score: Math.min(25, (hasSection(/projects/) ? 8 : 0) + Math.min(9, bullets.length * 2) + Math.min(8, metricCount * 3)), detail: `${bullets.length} bullets, ${metricCount} with metrics` },
    { label: 'Coursework alignment', max: 15, score: Math.min(15, (hasSection(/education/) ? 7 : 0) + Math.min(8, cvSkills.length)), detail: `${cvSkills.length} skills evidenced overall` },
    { label: 'Leadership / extracurricular', max: 10, score: Math.min(10, (hasSection(/extracurricular/) ? 6 : 0) + (cvSet.has('Leadership') ? 4 : 0)), detail: hasSection(/extracurricular/) ? 'Leadership section present' : 'No leadership section' },
    { label: 'ATS & format safety', max: 15, score: Math.max(0, 15 - ats.traps.filter((t) => t.type === 'error').length * 5 - ats.traps.filter((t) => t.type === 'warn').length * 2), detail: ats.traps[0]?.detail || '' },
  ];
  const total = breakdown.reduce((a, b) => a + b.score, 0);

  const semanticTransfers = matched
    .map((m) => ({ m, ev: cvSkills.find((c) => c.skill === m.skill) }))
    .filter(({ ev }) => ev && ev.contextual)
    .map(({ m, ev }) => ({
      academicEvidence: ev.evidence,
      industrySkill: m.skill,
      confidence: 'high',
      explanation: `Your CV evidences "${ev.evidence}", which maps to the JD requirement "${m.skill}". Name it explicitly so ATS and recruiter both see it.`,
    }));

  const suggestions = [];
  bullets.slice(0, 8).forEach((b, i) => {
    const weak = WEAK.some((r) => r.test(b.text));
    if (!weak && hasMetric(b.text)) return;
    if (!hasMetric(b.text)) {
      suggestions.push({
        id: 'ask' + i, kind: 'ask', severity: 'high', locked: true, bulletId: b.id,
        title: 'Add real impact (anti-hallucination)',
        before: b.text, after: '',
        why: 'No measurable scale. We never invent numbers — give your real figure and we rewrite with only that fact.',
        microQuestion: 'How many users, students, records or requests did this handle?',
      });
    } else {
      const after = b.text.replace(/^worked on/i, 'Built').replace(/^made/i, 'Developed')
        .replace(/^helped( with)?/i, 'Contributed to').replace(/^responsible for/i, 'Owned')
        .replace(/^used/i, 'Applied').replace(/^participated in/i, 'Collaborated on');
      suggestions.push({
        id: 'fix' + i, kind: 'rewrite', severity: 'med', locked: false, bulletId: b.id,
        title: 'Stronger action verb', before: b.text,
        after: after.charAt(0).toUpperCase() + after.slice(1),
        why: 'Weak openers undersell student project work.', microQuestion: null,
      });
    }
  });
  semanticTransfers.slice(0, 3).forEach((t, i) => suggestions.push({
    id: 'sem' + i, kind: 'semantic', severity: 'low', locked: true, bulletId: null,
    title: `Label your ${t.industrySkill} skill`,
    before: `${t.academicEvidence} → ${t.industrySkill}`, after: '',
    why: t.explanation,
    microQuestion: `Confirm: did you personally use ${t.industrySkill} in that work? Only add it if true.`,
  }));
  missing.slice(0, 3).forEach((skill, i) => suggestions.push({
    id: 'gap' + i, kind: 'gap', severity: 'med', locked: true, bulletId: null,
    title: `Missing skill: ${skill}`, before: skill, after: '',
    why: 'Required by the JD, no evidence on CV. Build real proof with the 2-week roadmap instead of faking the keyword.',
    microQuestion: 'See the Gap Roadmap tab for a micro-project plan.',
  }));

  const heatWeights = { header: 26, skills: 20, projects: 20, education: 12, experience: 12, summary: 8, extracurricular: 6, certifications: 4, links: 4, contact: 6 };
  const heatmap = (cv.blocks || []).map((b) => ({
    blockId: b.id, section: b.section,
    attentionPct: heatWeights[b.section] || 5,
    verdict: (heatWeights[b.section] || 5) >= 18 ? 'hot' : (heatWeights[b.section] || 5) >= 10 ? 'warm' : 'cold',
    note: b.section === 'header' ? 'Name + headline is the first fixation point.'
      : b.section === 'skills' ? 'Recruiters scan skills against the JD in seconds.'
      : b.section === 'projects' ? 'First project bullet decides whether they keep reading.'
      : 'Lower attention in a 6-second scan — keep it tight.',
  })).sort((a, b) => b.attentionPct - a.attentionPct)
    .map((z, i) => ({ ...z, rank: i + 1 }));

  const roadmap = {
    missing,
    niceToHave: [],
    readinessPct: jdSkills.length ? Math.round(100 * matched.length / jdSkills.length) : 50,
    roleTitle: (jd.split('\n')[0] || '').slice(0, 60),
    plan: missing.slice(0, 4).map((skill, i) => ({
      skill, week: i < 2 ? 1 : 2,
      project: `Build a small public project that uses ${skill} end-to-end and publish it on GitHub with a README (problem, demo, what you learned).`,
      segments: [
        { from: i * 3 + 1, to: i * 3 + 2, label: `Learn core ${skill} from official docs` },
        { from: i * 3 + 3, to: i * 3 + 5, label: 'Build + push to GitHub' },
        { from: Math.min(14, i * 3 + 6), to: Math.min(14, i * 3 + 6), label: 'Add one honest CV bullet with real scope' },
      ],
    })),
  };

  const ambitious = bullets.filter((b) => /scalable|real-time|ai|machine learning|optimized|led|deployed|secure/i.test(b.text));
  const pool = [...ambitious, ...bullets.filter((b) => !hasMetric(b.text)), ...bullets].slice(0, 3);
  const interview = pool.map((b, i) => ({
    rank: i + 1,
    severity: ambitious.includes(b) ? 'high' : 'medium',
    claim: b.text,
    questions: [
      'Walk me through exactly how you built this — architecture, tools, and your personal contribution vs the team.',
      'What broke or was hardest, and how did you debug it?',
      hasMetric(b.text) ? 'How did you measure that number, and what would you improve next?'
        : 'How many users or records did it handle, and how do you know it worked well?',
    ],
  }));

  return {
    score: { total, breakdown },
    provider: 'deterministic', engine: 'nodejs-json',
    market: (MARKETS[marketKey] || MARKETS.us).label,
    semanticTransfers, suggestions, heatmap, roadmap, interview, ats,
  };
}

/* Optional Groq enhancement of suggestions (structured JSON, no invented metrics) */
async function groqEnhance(cv, jd, result) {
  const key = process.env.GROQ_API_KEY || process.env.AI_API_KEY;
  if (!key) return result;
  const models = [...new Set([process.env.AI_MODEL || 'openai/gpt-oss-120b', 'openai/gpt-oss-120b', 'openai/gpt-oss-20b'])];
  for (const model of models) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 25000);
      const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST', signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model, temperature: 0.2, response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: 'Student-first CV evaluator. Return ONLY JSON {"suggestions":[{"title":"","before":"","after":"","why":"","microQuestion":null}]}. NEVER invent metrics or experience. If impact is missing, microQuestion asks for the real number and after stays empty.' },
            { role: 'user', content: `CV:\n${cvText(cv)}\n\nJOB:\n${jd}` },
          ],
        }),
      });
      clearTimeout(t);
      if (r.status === 404) continue;
      if (!r.ok) return result;
      const j = await r.json();
      const parsed = JSON.parse(j.choices[0].message.content);
      if (Array.isArray(parsed.suggestions) && parsed.suggestions.length) {
        const ai = parsed.suggestions.slice(0, 6).map((s, i) => ({
          id: 'ai' + i, kind: s.after ? 'rewrite' : 'ask',
          severity: 'med', locked: !s.after, bulletId: null,
          title: s.title || 'AI suggestion', before: s.before || '', after: s.after || '',
          why: s.why || '', microQuestion: s.microQuestion || null,
        }));
        result.suggestions = [...ai, ...result.suggestions.filter((s) => s.kind === 'gap')];
        result.provider = 'groq';
      }
      return result;
    } catch { return result; }
  }
  return result;
}

/* ---------------- API routes ---------------- */
app.get('/api/health', (req, res) => {
  const groq = !!(process.env.GROQ_API_KEY || process.env.AI_API_KEY);
  res.json({
    ok: true, engine: 'nodejs-json', provider: groq ? 'groq' : 'deterministic',
    providers: { active: groq ? 'groq' : 'deterministic', groqConfigured: groq, geminiConfigured: false },
  });
});

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });
app.post('/api/parse', upload.single('cv'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Upload a PDF, DOCX or TXT file.' });
    const name = req.file.originalname.toLowerCase();
    let raw = '';
    if (name.endsWith('.pdf')) {
      const { PDFParse } = require('pdf-parse');
      const parser = new PDFParse({ data: req.file.buffer });
      raw = (await parser.getText()).text;
      if (parser.destroy) await parser.destroy();
    } else if (name.endsWith('.docx')) {
      raw = (await require('mammoth').extractRawText({ buffer: req.file.buffer })).value;
    } else if (name.endsWith('.txt')) {
      raw = req.file.buffer.toString('utf8');
    } else {
      return res.status(400).json({ error: 'Only PDF, DOCX or TXT files are accepted.' });
    }
    raw = clean(raw);
    if (raw.length < 40) return res.status(422).json({ error: 'Almost no text extracted — scanned/image PDF? Export a text PDF instead.' });
    const cv = parseCv(raw);
    res.json({ cv, ats: atsReport(raw, req.body.market || 'us'), filename: req.file.originalname });
  } catch (e) { res.status(500).json({ error: 'Parse failed: ' + e.message }); }
});

app.post('/api/analyze', async (req, res) => {
  const { cv, jd, market } = req.body || {};
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  try {
    if (!cv || !Array.isArray(cv.blocks) || !cv.blocks.length) throw new Error('Upload a CV first.');
    if (!jd || clean(jd).length < 40) throw new Error('Paste a fuller job description.');
    send('progress', { pct: 20, stage: 'Parsing CV structure…' });
    send('progress', { pct: 45, stage: 'Semantic skill matching (transferable evidence)…' });
    send('progress', { pct: 70, stage: 'Student-first scoring: projects, coursework, leadership…' });
    let result = analyze(cv, jd, MARKETS[market] ? market : 'us');
    result = await groqEnhance(cv, jd, result);
    send('progress', { pct: 95, stage: 'Building roadmap & interview defense…' });
    send('result', result);
    send('done', { ok: true });
  } catch (e) { send('error', { message: e.message }); }
  res.end();
});

app.post('/api/rewrite', (req, res) => {
  const text = clean(req.body.text || '');
  const answer = clean(req.body.answer || '');
  if (!text) return res.status(400).json({ error: 'Bullet text missing.' });
  if (!answer) return res.json({ rewritten: text });
  const base = text.replace(/^worked on/i, 'Built').replace(/^made/i, 'Developed')
    .replace(/^helped( with)?/i, 'Contributed to').replace(/^responsible for/i, 'Owned')
    .replace(/\.$/, '');
  const rewritten = /\d/.test(answer) && answer.split(/\s+/).length <= 8
    ? `${base.charAt(0).toUpperCase() + base.slice(1)}, reaching ${answer}.`
    : `${base.charAt(0).toUpperCase() + base.slice(1)} — ${answer.replace(/\.$/, '')}.`;
  res.json({ rewritten });
});

app.post('/api/github-audit', async (req, res) => {
  const url = String(req.body.url || '');
  const cv = String(req.body.cvText || '').toLowerCase();
  const m = url.match(/github\.com\/([A-Za-z0-9-]+)(?:\/([A-Za-z0-9_.-]+))?/);
  if (!m) return res.json({ ok: false, error: 'Paste a valid github.com URL.' });
  const [, user, repo] = m;
  const headers = { 'User-Agent': 'AI-Resume-Analyzer', Accept: 'application/vnd.github+json' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  try {
    if (!repo) {
      const r = await fetch(`https://api.github.com/users/${user}/repos?sort=updated&per_page=20`, { headers });
      if (r.status === 404) return res.json({ ok: false, error: `GitHub user "${user}" not found.` });
      if (r.status === 403) return res.json({ ok: false, error: 'GitHub rate limit hit. Add GITHUB_TOKEN in .env or retry later.' });
      if (!r.ok) return res.json({ ok: false, error: 'GitHub API error ' + r.status });
      const repos = await r.json();
      const langs = [...new Set(repos.map((x) => x.language).filter(Boolean))];
      return res.json({
        ok: true, type: 'profile', user, publicRepos: repos.length,
        repos: repos.slice(0, 8).map((x) => ({
          name: x.name, language: x.language, stars: x.stargazers_count,
          fork: x.fork, hasDesc: !!x.description,
        })),
        suggestAdd: langs.filter((l) => !cv.includes(l.toLowerCase())),
      });
    }
    const r = await fetch(`https://api.github.com/repos/${user}/${repo}`, { headers });
    if (r.status === 404) return res.json({ ok: false, error: `Repo ${user}/${repo} not found.` });
    if (r.status === 403) return res.json({ ok: false, error: 'GitHub rate limit hit. Add GITHUB_TOKEN in .env or retry later.' });
    if (!r.ok) return res.json({ ok: false, error: 'GitHub API error ' + r.status });
    const d = await r.json();
    let languages = [];
    try {
      const lr = await fetch(`https://api.github.com/repos/${user}/${repo}/languages`, { headers });
      if (lr.ok) {
        const obj = await lr.json();
        const totalBytes = Object.values(obj).reduce((a, b) => a + b, 0) || 1;
        languages = Object.entries(obj).map(([name, bytes]) => ({ name, pct: Math.round(100 * bytes / totalBytes) }));
      }
    } catch {}
    let readmeQuality = 'missing';
    try {
      const rr = await fetch(`https://api.github.com/repos/${user}/${repo}/readme`, { headers });
      if (rr.ok) readmeQuality = 'present';
    } catch {}
    const verdicts = [
      { ok: !!d.description, msg: d.description ? 'Has a clear description.' : 'Missing description — recruiters bounce.' },
      { ok: readmeQuality === 'present', msg: readmeQuality === 'present' ? 'README present.' : 'No README — add problem, demo, tech stack, how to run.' },
      { ok: !d.fork, msg: d.fork ? 'This is a fork — show your own original work too.' : 'Original repository.' },
    ];
    res.json({
      ok: true, type: 'repo', user, repo,
      stars: d.stargazers_count, forks: d.forks_count, readmeQuality,
      lastPushDaysAgo: Math.floor((Date.now() - new Date(d.pushed_at)) / 86400000),
      languages, verdicts,
      suggestAdd: languages.map((l) => l.name).filter((l) => !cv.includes(l.toLowerCase())),
    });
  } catch (e) { res.json({ ok: false, error: 'Could not reach GitHub: ' + e.message }); }
});

app.post('/api/coursework', (req, res) => {
  const subjects = Array.isArray(req.body.subjects) ? req.body.subjects : [];
  if (!subjects.length) return res.status(400).json({ error: 'Enter at least one subject.' });
  const results = subjects.map((subject) => {
    const hit = COURSEWORK.find((c) => new RegExp(c.match, 'i').test(subject));
    return hit
      ? { subject, skill: hit.skill, bullet: hit.bullet }
      : { subject, skill: 'Transferable', bullet: `Applied concepts from ${subject} in coursework projects — add your project name, tools and result to make this concrete` };
  });
  res.json({ results });
});

/* assistant chat -> trained local engine (knowledge.json) + optional Groq */
const KNOWLEDGE = readJson('knowledge.json', { roles: {}, skills: {}, topics: {} });
const CV_TOPICS = /cv|resume|job|nokri|naukri|skill|ats|interview|github|project|course|degree|student|graduate|career|apply|salary|remote|freelancing|internship|linkedin|cover letter|accountant|accountain|developer|designer|teacher|engineer|manager|freelancer|nurse|doctor|banker|sales|seekh|learn|growth|scope|ban sakta|ban skta|become|shukriya|thanks|thank|salam|assalam|hello|hey|hi\b|kaise|kese|kon|kaun|kar sakte|bye|hafiz|acha|theek|samajh|haan|nahi|morning|evening|night|bakhair|haal|hal|ok|okay|yes|no\b|my|mine|this|it\b/i;

function trainedAssistant(message, lang, cv) {
  const ur = lang === 'ur';
  const low = message.toLowerCase();
  const low0 = low.trim().replace(/[.?!]+$/, '');
  const cvText = cv && cv.text ? cv.text : '';
  const cvSkills = cvText ? extractSkills(cvText).map((s) => s.skill) : [];

  const GREETINGS = [
    [/^(assalam|asalam|salam|aoa|assalam o alaikum|assalamualaikum|asalam o alaikum)( bhai| dost)?$/,
     'Wa-Alaikum-Assalam! Kaise ho? CV, job ya interview ke baare mein kuch poochna hai to batao.',
     'Wa-Alaikum-Assalam! How are you? Ask me anything about your CV, jobs or interviews.'],
    [/^(hi|hii+|hyy+)$/, 'Hey! Kaise ho? Apna CV upload karo ya CV ke baare mein kuch poochho.',
     'Hey! How are you? Upload your CV or ask me anything about it.'],
    [/^(hello|helo|hallo)$/, 'Hello! Main tumhara CV Assistant hoon. CV upload karo ya koi sawal poochho.',
     'Hello! I am your CV Assistant. Upload your CV or ask me a question.'],
    [/^(hey|heyy+)$/, 'Hey! Batao, CV mein kya madad chahiye?', 'Hey! Tell me, how can I help with your CV?'],
    [/^(good morning|subah bakhair)$/, 'Good morning! Aaj CV behtar karte hain — CV upload karo ya sawal poochho.',
     'Good morning! Let us improve your CV today — upload it or ask a question.'],
    [/^(good evening|sham bakhair)$/, 'Good evening! CV ke baare mein kya janna hai?',
     'Good evening! What would you like to know about your CV?'],
    [/^(good night|shab bakhair)$/, 'Good night! Kal CV par kaam karte hain. Allah Hafiz!',
     'Good night! We will work on your CV tomorrow. Take care!'],
    [/^(kaise ho|kese ho|kaisay ho|how are you|kya haal hai|kya hal hai)$/,
     'Main bilkul theek hoon, shukriya! Tum sunao, CV ka kya plan hai?',
     'I am doing great, thank you! How about you — what is the plan for your CV?'],
    [/^(tum kon ho|tum kaun ho|who are you|apna naam batao|tumhara naam kya hai|your name)$/,
     'Main AI Resume Analyzer ka Assistant hoon. Main tumhara CV parh kar skills, kamzor lines, missing sections aur best jobs bata sakta hoon.',
     'I am the AI Resume Analyzer Assistant. I can read your CV and tell you your skills, weak lines, missing sections and best matching jobs.'],
    [/^(kya kar sakte ho|kya kar saktay ho|what can you do|tum kya karte ho)$/,
     'Main ye kar sakta hoon:\n1) CV parh kar skills batana\n2) Kamzor lines aur missing sections batana\n3) Tumhari skills se best jobs batana\n4) ATS aur interview ki tayyari samjhana\n+ button se CV upload karke shuru karo.',
     'Here is what I can do:\n1) Read your CV and list your skills\n2) Find weak lines and missing sections\n3) Show best jobs for your skills\n4) Explain ATS and interview prep\nStart by uploading your CV with the + button.'],
    [/^(bye|goodbye|allah hafiz|khuda hafiz|chalta hoon|chalti hoon)$/,
     'Allah Hafiz! Jab CV par kaam karna ho, main yahin hoon.',
     'Goodbye! I will be here whenever you want to work on your CV.'],
    [/^(ok|okay|acha|accha|theek hai|thik hai|samajh gaya|samajh gayi|got it)$/,
     'Bohat khoob! Aur kuch poochna ho to batao.', 'Great! Let me know if you want to ask anything else.'],
    [/^(haan|han|ji|yes|yeah|yup)$/, 'Theek hai, batao kya karna hai — CV upload karna hai ya koi sawal hai?',
     'Alright, what would you like to do — upload your CV or ask a question?'],
    [/^(nahi|nahin|no|nope)$/, 'Koi baat nahi. Jab madad chahiye ho, bas likh dena.',
     'No problem. Just message me whenever you need help.'],
  ];
  for (const [pattern, replyUr, replyEn] of GREETINGS) {
    if (pattern.test(low0)) return ur ? replyUr : replyEn;
  }
  if (/\b(shukriya|thanks|thank you|meharbani)\b/.test(low)) {
    return ur ? 'Koi baat nahi! CV ke baare mein aur kuch poochna ho to batao.'
              : 'You are welcome! Ask me anything else about your CV.';
  }
  // did you see my CV?
  if (/cv\s*(dekhi|dakhi|parhi|padhi|read|seen|check ki|dekha|parha)|(dekhi|dakhi|parhi)\s*hai|did you (see|read|check)/.test(low)) {
    if (cvText) {
      const sections = (cv.sections || []).join(', ') || 'koi section detect nahi hua';
      return ur
        ? `Ji haan, maine tumhara CV parh liya hai (${cv.filename || 'CV'}). Is mein ye sections hain: ${sections}, aur ye skills mili hain: ${cvSkills.join(', ') || 'koi skill detect nahi hui'}. Ab batao, CV ke baare mein kya janna hai — skills, kamzor lines, missing sections ya best job?`
        : `Yes, I have read your CV (${cv.filename || 'CV'}). It has these sections: ${sections}, and these skills: ${cvSkills.join(', ') || 'none detected'}. What would you like to know — skills, weak lines, missing sections or best matching job?`;
    }
    return ur ? 'Abhi tumne CV upload nahi kiya. Neeche + button dabakar apna CV upload karo, phir main usay parh kar jawab dunga.'
              : 'You have not uploaded your CV yet. Tap the + button below to upload it, then I will read it and answer.';
  }
  // can I become X?
  const roleNames = Object.keys(KNOWLEDGE.roles).sort((a, b) => b.length - a.length);
  const roleHit = roleNames.find((r) => low.includes(r)) ||
    (low.includes('accountain') ? 'accountant' : null);
  if (roleHit && /ban sakta|ban sakti|ban skta|become|banna|banu|banun/.test(low)) {
    const info = KNOWLEDGE.roles[roleHit];
    const roleName = roleHit.replace(/\b\w/g, (c) => c.toUpperCase());
    if (cvText) {
      const matched = info.skills.filter((s) => cvSkills.includes(s));
      const missing = info.skills.filter((s) => !cvSkills.includes(s));
      if (matched.length >= info.skills.length - 1) {
        return ur ? `Haan, tum ${roleName} ban sakte ho. Tumhare CV mein pehle se ye skills hain: ${matched.join(', ')}. Bas ${info.path} par focus karo aur CV mein ye saaf likho.`
                  : `Yes, you can become a ${roleName}. Your CV already shows: ${matched.join(', ')}. Focus on ${info.path} and list it clearly on your CV.`;
      }
      if (matched.length) {
        return ur ? `Ban sakte ho, lekin abhi kuch seekhna hoga. Tumhare paas ye skills hain: ${matched.join(', ')}. ${roleName} ke liye ye aur chahiye: ${missing.join(', ')}. Rasta ye hai: ${info.path}. Chhota sa course ya project karke CV mein add karo.`
                  : `You can, but you need to learn a bit more. You already have: ${matched.join(', ')}. For ${roleName} you also need: ${missing.join(', ')}. Path: ${info.path}.`;
      }
      return ur ? `Abhi tumhare CV mein ${roleName} wali skills nazar nahi aa rahi. Is ke liye chahiye: ${info.skills.join(', ')}. Rasta ye hai: ${info.path}. Agar dilchaspi hai to pehle ek basic course karo, phir CV update karo.`
                : `Your CV does not show ${roleName} skills yet. You need: ${info.skills.join(', ')}. Path: ${info.path}. Start with a basic course, then update your CV.`;
    }
    return ur ? `${roleName} banne ke liye chahiye: ${info.path}. Apna CV upload karo to main bata dunga ke tumhari current skills is ke liye kitni match karti hain.`
              : `To become a ${roleName} you need: ${info.path}. Upload your CV and I will check how your current skills match.`;
  }
  if (roleHit && /kaam kya|kya karta|kya karti|tasks|growth|future|scope/.test(low)) {
    const info = KNOWLEDGE.roles[roleHit];
    const roleName = roleHit.replace(/\b\w/g, (c) => c.toUpperCase());
    return ur ? `${roleName} ka kaam: ${info.tasks}. Growth: ${info.growth}.`
              : `A ${roleName} does: ${info.tasks}. Growth path: ${info.growth}.`;
  }
  // knowledge topics
  for (const [topic, text] of Object.entries(KNOWLEDGE.topics)) {
    if (low.includes(topic)) return text;
  }
  // how to learn a skill
  if (/seekh|learn|sikh/.test(low)) {
    for (const [skill, info] of Object.entries(KNOWLEDGE.skills)) {
      if (low.includes(skill)) {
        const name = skill.replace(/\b\w/g, (c) => c.toUpperCase());
        return ur ? `${name} seekhne ka rasta: ${info.learn}. Waqt: ${info.time}. Is se ye jobs mil sakti hain: ${info.jobs}.`
                  : `To learn ${name}: ${info.learn}. Time needed: ${info.time}. Jobs it opens: ${info.jobs}.`;
      }
    }
  }
  // CV-aware questions
  if (cvText) {
    if (/best job|suitable|konsi job|kaunsi job|matching job|job.*match|match.*job/.test(low)) {
      const ranked = loadJobs().map((job) => {
        const matched = job.skills.filter((s) => cvSkills.includes(s));
        return { ...job, matched, score: Math.round(100 * matched.length / job.skills.length) };
      }).sort((a, b) => b.score - a.score).slice(0, 3);
      const list = ranked.map((j, i) => `${i + 1}. ${j.title} — ${j.company} (${j.location}) — ${j.score}% match`).join('\n');
      return ur ? `Tumhari skills (${cvSkills.join(', ')}) ke hisaab se best jobs ye hain:\n${list}\nSab se pehle ${ranked[0].title} par apply karo.`
                : `Based on your skills (${cvSkills.join(', ')}), your best jobs are:\n${list}\nApply first to ${ranked[0].title}.`;
    }
    if (/kamzor|weak|galat|error|mistake/.test(low)) {
      const lines = cvText.split('\n').map((l) => l.trim()).filter((l) => l.length > 15);
      const weak = lines.filter((l) => /^(worked on|helped|responsible for|did|made)\b/i.test(l.replace(/^[-•*]\s*/, '')));
      const noMetric = lines.filter((l) => !/\d/.test(l)).slice(0, 2);
      const parts = [];
      if (weak.length) parts.push((ur ? 'Ye lines kamzor hain: ' : 'These lines are weak: ') + weak.slice(0, 2).join(' | '));
      if (noMetric.length) parts.push((ur ? 'In lines mein number nahi hai: ' : 'These lines have no numbers: ') + noMetric.join(' | '));
      parts.push(ur ? 'Fix: "Worked on" ki jagah "Built/Developed" likho aur asal number add karo (kitne users, kitne records).'
                    : 'Fix: replace "Worked on" with "Built/Developed" and add a real number (users, records).');
      return parts.join('\n');
    }
    if (/skill/.test(low)) {
      return ur ? `Tumhare CV mein ye skills mili hain: ${cvSkills.join(', ') || 'koi skill detect nahi hui'}. Inhein CV ke Skills section mein saaf likho taake ATS bhi parh sake.`
                : `I found these skills in your CV: ${cvSkills.join(', ') || 'none detected'}. List them clearly in a Skills section so the ATS can read them too.`;
    }
    if (/missing|kami|section|behtar|improve/.test(low)) {
      const sections = cv.sections || [];
      const missing = ['projects', 'skills', 'education', 'extracurricular'].filter((s) => !sections.includes(s));
      return ur ? (missing.length
        ? `Tumhare CV mein ye sections missing hain: ${missing.join(', ')}. Ye add karne se CV mazboot ho jayega. Har project line mein number aur strong verb (Built, Developed) use karo.`
        : 'Saare main sections mojood hain. Ab har project line mein number add karo aur job ki skills saaf likho, CV aur mazboot ho jayega.')
        : (missing.length
        ? `Your CV is missing these sections: ${missing.join(', ')}. Adding them will make your CV stronger. Use numbers and strong verbs (Built, Developed) in project lines.`
        : 'All main sections are present. Now add numbers to project lines and list job skills clearly.');
    }
    if (/score/.test(low)) {
      return ur ? 'Exact score ke liye CV Check page kholo, job description paste karke Live Analysis chalao — wahan score, fixes aur matching jobs sab milenge.'
                : 'For an exact score, open the CV Check page, paste a job description and run Live Analysis.';
    }
  }
  // general topics
  if (/ats/.test(low)) {
    return ur ? 'ATS wo computer program hai jo company mein sab se pehle tumhara CV parhta hai. Agar CV mein tables, columns ya photo zyada hon to ATS confuse ho jata hai aur CV reject ho sakta hai. CV simple rakho: ek column, saaf headings (Education, Projects, Skills), aur text-based PDF. CV Check page par ATS check bhi ho jata hai.'
              : 'ATS is the software that reads your CV before a human does. Tables, columns and photos confuse it and can get your CV rejected. Keep your CV simple: one column, clear headings (Education, Projects, Skills), and a text-based PDF. The CV Check page also runs an ATS check.';
  }
  if (/interview/.test(low)) {
    return ur ? 'Interview ki tayyari ke 3 steps:\n1) Apne har project ko simple alfaaz mein samjha sako — kya banaya, kaise banaya, tumhara kaam kya tha.\n2) Jo number CV mein likha hai, wo kahan se aaya, ye bata sako.\n3) CV Check page par analysis chalao — Interview Questions tab mein tumhare CV ke mushkil sawal pehle se mil jayenge.'
              : 'Interview prep in 3 steps:\n1) Explain each project simply — what you built, how, and your role.\n2) Know where every number on your CV came from.\n3) Run analysis on the CV Check page — the Interview Questions tab gives you the tough questions in advance.';
  }
  if (/cv\s*(kaisa|kesi|kaisi|theek|acha|check karo|check kar do)|how is my cv|check my cv/.test(low)) {
    return ur ? 'Pehle + button se apna CV upload karo, phir main bataunga ke CV kaisa hai.'
              : 'First upload your CV with the + button, then I will tell you how it looks.';
  }
  if (/job\s*(chahiye|chaiya|dhundo|dhoondo|mil sakti)|nokri|naukri|i need a job|find.*job/.test(low)) {
    return ur ? 'Job ke liye pehle CV upload karo, phir main tumhari skills se matching best jobs bata dunga. CV Check page par Best Jobs section mein bhi list mil jayegi.'
              : 'Upload your CV first, then I will show the best jobs matching your skills. You can also see the list in the Best Jobs section on the CV Check page.';
  }
  return ur ? 'Samajh gaya. Mujh se ye pooch sakte ho: "Meri skills kya hain?", "Mere liye best job konsi hai?", "CV mein kya missing hai?", "ATS kya hota hai?" — ya + button se CV upload karo, phir main tumhare CV ko dekh kar jawab dunga.'
            : 'Got it. You can ask me: "What are my skills?", "Which job is best for me?", "What is missing in my CV?", "What is ATS?" — or upload your CV with the + button and I will answer based on it.';
}

app.post('/api/assistant', async (req, res) => {
  const message = clean(req.body.message || '');
  if (!message) return res.status(400).json({ error: 'Please write a question first.' });
  const lang = req.body.lang === 'ur' ? 'ur' : 'en';
  const cv = req.body.cv || null;
  if (!cv && !CV_TOPICS.test(message)) {
    return res.json({
      reply: lang === 'ur'
        ? 'Main sirf CV, jobs aur interview se related sawalon ke jawab deta hoon. + button se apna CV upload karo, ya CV behtar karne, ATS, skills ya interview ki tayyari ke baare mein poochho.'
        : 'I only answer questions related to your CV, jobs and interviews. Upload your CV with the + button, or ask about improving your CV, ATS, skills or interview prep.',
      provider: 'local',
    });
  }
  const key = process.env.GROQ_API_KEY || process.env.AI_API_KEY;
  if (key) {
    const models = [...new Set([process.env.AI_MODEL || 'openai/gpt-oss-120b', 'openai/gpt-oss-120b', 'openai/gpt-oss-20b'])];
    for (const model of models) {
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 25000);
        const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST', signal: ctrl.signal,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
          body: JSON.stringify({
            model, temperature: 0.4,
            messages: [
              { role: 'system', content: `You are the AI Resume Analyzer Assistant for university students. Only answer questions about CVs, resumes, jobs, skills, ATS and interview preparation; politely refuse anything else. Reply in ${lang === 'ur' ? 'simple Roman Urdu' : 'simple English'}, short sentences, max 180 words. Never invent fake experience or metrics for the user.${cv && cv.text ? ' The user uploaded this CV, use it in your answer:\n' + cv.text.slice(0, 4000) : ''}` },
              ...(Array.isArray(req.body.history) ? req.body.history.slice(-6) : []),
              { role: 'user', content: message },
            ],
          }),
        });
        clearTimeout(t);
        if (r.status === 404) continue;
        if (!r.ok) break;
        const j = await r.json();
        return res.json({ reply: j.choices[0].message.content.trim(), provider: 'groq' });
      } catch { break; }
    }
  }
  res.json({ reply: trainedAssistant(message, lang, cv), provider: 'local' });
});

/* extension: rank jobs from the user's screen against their CV */
app.post('/api/rank-jobs', (req, res) => {
  const cvText = req.body.cvText || req.body.text || '';
  const jobsIn = Array.isArray(req.body.jobs) ? req.body.jobs : [];
  if (!cvText.trim()) return res.status(400).json({ error: 'Upload your CV first.' });
  if (!jobsIn.length) return res.status(400).json({ error: 'No jobs found on this screen.' });
  const have = extractSkills(cvText).map((s) => s.skill);
  const ranked = jobsIn.slice(0, 30).map((job) => {
    const needed = extractSkills(`${job.title || ''} ${job.company || ''} ${job.text || ''}`).map((s) => s.skill);
    const matched = needed.filter((s) => have.includes(s));
    const missing = needed.filter((s) => !have.includes(s));
    return { title: job.title || 'Job', company: job.company || '', location: job.location || '',
             url: job.url || '', matched, missing,
             matchScore: needed.length ? Math.round(100 * matched.length / needed.length) : 0 };
  }).sort((a, b) => b.matchScore - a.matchScore);
  const best = ranked[0];
  let suggestion = '';
  if (best) {
    if (best.matchScore >= 70) suggestion = `Best job for you: ${best.title} (${best.matchScore}% match). Your skills ${best.matched.join(', ')} fit this job well. Apply first to this one.`;
    else if (best.matchScore >= 40) suggestion = `Best job for you: ${best.title} (${best.matchScore}% match). You match ${best.matched.join(', ') || 'some skills'}; learn ${best.missing.slice(0, 3).join(', ')} to become a stronger candidate.`;
    else suggestion = `None of these jobs match your CV strongly yet. Closest is ${best.title} (${best.matchScore}%). Learn ${best.missing.slice(0, 3).join(', ')} and update your CV.`;
  }
  res.json({ skills: have, jobs: ranked, best, suggestion });
});

/* ---- FR001 User Registration + Login (data/users.json) ---- */
const USERS_FILE = path.join(__dirname, 'data', 'users.json');
const loadUsers = () => readJson('users.json', []);
const hashPw = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
app.post('/api/register', (req, res) => {
  const name = clean(req.body.name || '');
  const email = clean(req.body.email || '').toLowerCase();
  const password = String(req.body.password || '');
  const status = ['Student', 'Fresh Graduate', 'Experienced Professional'].includes(req.body.status)
    ? req.body.status : 'Student';
  if (!name) return res.status(400).json({ error: 'Naam likho.' });
  if (!/^[\w.+-]+@[\w-]+\.[\w.]+$/.test(email)) return res.status(400).json({ error: 'Sahi email likho (jaise name@gmail.com).' });
  if (password.length < 8 || !/\d/.test(password)) return res.status(400).json({ error: 'Password kam se kam 8 characters ka ho aur us mein number bhi ho.' });
  const users = loadUsers();
  if (users.some((u) => u.email === email)) return res.status(409).json({ error: 'Ye email pehle se registered hai. Login karo.' });
  const salt = crypto.randomBytes(16).toString('hex');
  const user = { id: crypto.randomUUID(), name, email, status, salt, passwordHash: hashPw(password, salt), created_at: new Date().toISOString() };
  users.push(user);
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
  res.json({ user: { id: user.id, name, email, status } });
});
app.post('/api/login', (req, res) => {
  const email = clean(req.body.email || '').toLowerCase();
  const password = String(req.body.password || '');
  const user = loadUsers().find((u) => u.email === email);
  if (!user || hashPw(password, user.salt) !== user.passwordHash)
    return res.status(401).json({ error: 'Email ya password galat hai.' });
  res.json({ user: { id: user.id, name: user.name, email: user.email, status: user.status } });
});

/* ---- FR004 Smart Job Recommendation (data/jobs.json) ---- */
const JOBS_FILE = path.join(__dirname, 'data', 'jobs.json');
const loadJobs = () => readJson('jobs.json', []);
app.get('/api/jobs', (req, res) => res.json(loadJobs()));
app.post('/api/recommend', (req, res) => {
  let skills = Array.isArray(req.body.skills) ? req.body.skills : [];
  if (!skills.length && req.body.cv) skills = extractSkills(cvText(req.body.cv)).map((s) => s.skill);
  if (!skills.length && req.body.text) skills = extractSkills(req.body.text).map((s) => s.skill);
  if (!skills.length) return res.status(400).json({ error: 'Pehle CV upload karo, phir jobs recommend hongi.' });
  const have = new Set(skills);
  const ranked = loadJobs().map((job) => {
    const matched = job.skills.filter((s) => have.has(s));
    const missing = job.skills.filter((s) => !have.has(s));
    return { ...job, matched, missing, matchScore: Math.round(100 * matched.length / job.skills.length) };
  }).sort((a, b) => b.matchScore - a.matchScore);
  res.json({ skills, jobs: ranked });
});
/* Admin: add a job -> FR005 alerts fire for matching users */
app.post('/api/jobs', (req, res) => {
  const title = clean(req.body.title || ''), company = clean(req.body.company || '');
  const skills = Array.isArray(req.body.skills) ? req.body.skills : [];
  if (!title || !company || !skills.length) return res.status(400).json({ error: 'Job title, company aur skills lazmi hain.' });
  const jobs = loadJobs();
  const job = { id: 'job' + Date.now(), title, company, location: clean(req.body.location || 'Remote'),
    type: clean(req.body.type || 'Full-time'), skills, description: clean(req.body.description || '') };
  jobs.unshift(job);
  fs.writeFileSync(JOBS_FILE, JSON.stringify(jobs, null, 2));
  const alerts = readJson('alerts.json', []);
  const notes = readJson('notifications.json', []);
  let notified = 0;
  for (const a of alerts) {
    const matched = skills.filter((s) => (a.skills || []).includes(s));
    if (matched.length) {
      notes.unshift({ id: crypto.randomUUID(), email: a.email, jobId: job.id,
        message: `Nayi job tumhari skills se match karti hai: ${title} at ${company} (${matched.join(', ')})`,
        created_at: new Date().toISOString(), read: false });
      notified++;
    }
  }
  fs.writeFileSync(path.join(__dirname, 'data', 'notifications.json'), JSON.stringify(notes.slice(0, 200), null, 2));
  res.json({ job, notified });
});

/* ---- FR005 Job Alerts ---- */
app.post('/api/alerts', (req, res) => {
  const email = clean(req.body.email || '').toLowerCase();
  let skills = Array.isArray(req.body.skills) ? req.body.skills : [];
  if (!skills.length && req.body.cv) skills = extractSkills(cvText(req.body.cv)).map((s) => s.skill);
  if (!/^[\w.+-]+@[\w-]+\.[\w.]+$/.test(email)) return res.status(400).json({ error: 'Sahi email likho.' });
  if (!skills.length) return res.status(400).json({ error: 'Pehle CV upload karo taake tumhari skills save hon.' });
  const alerts = readJson('alerts.json', []).filter((a) => a.email !== email);
  alerts.push({ email, skills, created_at: new Date().toISOString() });
  fs.writeFileSync(path.join(__dirname, 'data', 'alerts.json'), JSON.stringify(alerts, null, 2));
  res.json({ ok: true, message: `Job alerts ON ho gaye hain ${email} ke liye. Jab tumhari skills (${skills.join(', ')}) se matching nayi job aayegi, notification milega.` });
});
app.get('/api/notifications', (req, res) => {
  const email = clean(req.query.email || '').toLowerCase();
  res.json(readJson('notifications.json', []).filter((n) => !email || n.email === email));
});

/* sessions -> data/sessions.json */
app.post('/api/sessions', (req, res) => {
  const rows = loadSessions();
  const row = {
    id: crypto.randomUUID(),
    title: req.body.title || 'CV Snapshot',
    market: req.body.market || 'us',
    score: req.body.score ?? 0,
    cv_json: JSON.stringify(req.body.cv || {}),
    jd_text: req.body.jd || '',
    result_json: JSON.stringify(req.body.result || {}),
    created_at: new Date().toISOString(),
  };
  rows.unshift(row);
  saveSessions(rows.slice(0, 50));
  res.json({ id: row.id });
});
app.get('/api/sessions', (req, res) =>
  res.json(loadSessions().map(({ id, title, score, market, created_at }) => ({ id, title, score, market, created_at }))));
app.get('/api/sessions/:id', (req, res) => {
  const row = loadSessions().find((r) => r.id === req.params.id);
  if (!row) return res.status(404).json({ error: 'Session not found' });
  res.json(row);
});
app.delete('/api/sessions/:id', (req, res) => {
  saveSessions(loadSessions().filter((r) => r.id !== req.params.id));
  res.json({ ok: true });
});

app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

if (require.main === module) {
  app.listen(PORT, () => console.log(`AI Resume Analyzer running → http://localhost:${PORT}`));
}
module.exports = app;
