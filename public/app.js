/* AI Resume Analyzer app.js — Modular Vanilla ES6+ Client (fetch + SSE, zero frameworks) */

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

/* ------------------------------ State ------------------------------ */
const state = {
  cv: null,      // { blocks, meta }
  ats: null,     // { raw, traps }
  result: null,  // analysis result from SSE
  market: 'us',
  filename: '',
  selectedSessionId: '',
};

/* ------------------------------ Toast ------------------------------ */
let toastTimer;
function toast(msg) {
  let el = $('.toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
}

function esc(s) {
  const d = document.createElement('div');
  d.textContent = s ?? '';
  return d.innerHTML;
}

/* --------------------------- Sample Data --------------------------- */
const SAMPLE_CV = `Priya Sharma
priya.sharma@uni.edu  ·  +1 415 555 0184  ·  github.com/priyasharma
B.Sc. Computer Science, Class of 2026 — Riverside State University

SKILLS
Java, Python, HTML, CSS, JavaScript, SQL, Git, Agile

EDUCATION
B.Sc. Computer Science — Riverside State University — GPA 3.6/4.0
Relevant coursework: Database Systems, Data Structures & Algorithms, Operating Systems, Machine Learning

PROJECTS
University Library Database Project
- responsible for designing the database schema for a library management system
- worked on SQL queries for the lending and reservation modules
- built a small Java console interface for the librarian workflows

Campus Events Web App — group project, team of 4
- helped build the frontend pages for the event listing and registration flow
- participated in weekly agile sprints and code reviews

EXPERIENCE
Teaching Assistant — Introduction to Programming (Fall 2025)
- assisted the instructor with weekly lab sessions for 40 students
- graded assignments and held office hours

EXTRACURRICULAR
- member of the ACM student chapter; organized 2 coding events
- hackathon finalist, Riverside Hack 2025

github.com/priyasharma/library-db`;

const SAMPLE_JD = `Junior Backend / Full-Stack Software Engineer (New Grad 2026)

Requirements:
- Currently pursuing or recent B.Sc. in Computer Science or related field
- Strong foundation in SQL data modeling, relational databases, and REST API development
- Experience with Python, Java, or Node.js / TypeScript
- Familiarity with Git version control and automated software testing
- Docker / CI/CD experience is a plus

Nice to have:
- React or modern frontend JavaScript experience
- Agile team collaboration and clear technical communication`;

/* ------------------------- Engine Health & Sessions ----------------- */
async function initApp() {
  try {
    const res = await fetch('/api/health');
    const data = await res.json();
    const meta = $('#engineMeta');
    if (data.provider === 'groq') {
      meta.textContent = 'Engine: Groq AI + Deterministic Guardrails';
    } else if (data.provider === 'gemini') {
      meta.textContent = 'Engine: Gemini AI + Deterministic Guardrails';
    } else {
      meta.textContent = 'Engine: 24-Domain Semantic Taxonomy Core';
    }
  } catch {
    $('#engineMeta').textContent = 'Engine status unavailable';
  }
  await refreshSessions();
}

async function refreshSessions() {
  const select = $('#sessionSelect');
  if (!select) return;
  try {
    const res = await fetch('/api/sessions');
    const rows = await res.json();
    select.innerHTML = '<option value="">Saved sessions (JSON)…</option>';
    for (const r of rows) {
      const opt = document.createElement('option');
      opt.value = r.id;
      opt.textContent = `${r.title || 'CV Snapshot'} · ${r.score}/100 · ${String(r.market || 'us').toUpperCase()}`;
      select.appendChild(opt);
    }
  } catch {
    // ignore if offline
  }
}

$('#sessionSelect')?.addEventListener('change', async (e) => {
  const id = e.target.value;
  state.selectedSessionId = id;
  if (!id) return;
  try {
    const res = await fetch(`/api/sessions/${encodeURIComponent(id)}`);
    if (!res.ok) throw new Error('Session not found');
    const row = await res.json();
    state.cv = JSON.parse(row.cv_json || '{}');
    state.result = row.result_json && row.result_json !== '{}' ? JSON.parse(row.result_json) : null;
    state.market = row.market || 'us';
    const radio = document.querySelector(`#marketToggle input[value="${state.market}"]`);
    if (radio) radio.checked = true;
    $('#jdInput').value = row.jd_text || '';
    $('#cvFileName').textContent = row.title || id;
    renderCv();
    if (state.result) renderResult(state.result);
    toast('Loaded saved session');
  } catch (err) {
    toast('Could not load session: ' + err.message);
  }
});

$('#deleteSessionBtn')?.addEventListener('click', async () => {
  const id = $('#sessionSelect').value;
  if (!id) {
    toast('Select a saved session first.');
    return;
  }
  await fetch(`/api/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });
  await refreshSessions();
  toast('Session deleted');
});

/* ------------------------- CV Upload & Parsing ---------------------- */
const dropZone = $('#dropZone');
const fileInput = $('#fileInput');
const uploadStatus = $('#uploadStatus');

$('#pickBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  fileInput.click();
});
dropZone.addEventListener('click', () => fileInput.click());
dropZone.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    fileInput.click();
  }
});

['dragenter', 'dragover'].forEach((ev) =>
  dropZone.addEventListener(ev, (e) => {
    e.preventDefault();
    dropZone.classList.add('drag');
  })
);
['dragleave', 'drop'].forEach((ev) =>
  dropZone.addEventListener(ev, (e) => {
    e.preventDefault();
    dropZone.classList.remove('drag');
  })
);
dropZone.addEventListener('drop', (e) => {
  const f = e.dataTransfer?.files?.[0];
  if (f) handleFile(f);
});
fileInput.addEventListener('change', () => {
  if (fileInput.files?.[0]) handleFile(fileInput.files[0]);
});

async function handleFile(file) {
  uploadStatus.textContent = 'Parsing document…';
  const fd = new FormData();
  fd.append('cv', file);
  try {
    const res = await fetch('/api/parse', { method: 'POST', body: fd });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Parse failed.');
    state.cv = data.cv;
    state.ats = data.ats;
    state.result = null;
    state.filename = data.filename;
    $('#cvFileName').textContent = `· ${data.filename}`;
    renderCv();
    renderAts();
    // Auto-fill GitHub input if CV has a GitHub URL
    if (data.cv?.meta?.githubUrls?.length) {
      const gh=$('#ghInput'); if(gh) gh.value = data.cv.meta.githubUrls[0];
    }
    toast(`Parsed ${data.cv.blocks.length} CV sections`);
    uploadStatus.textContent = 'Parsed successfully — paste a target job description and run live analysis.';
  } catch (err) {
    uploadStatus.textContent = 'Parse failed: ' + err.message;
    toast('Parse failed: ' + err.message);
  }
}

function loadSampleDemo() {
  $('#jdInput').value = SAMPLE_JD;
  handleFile(new File([SAMPLE_CV], 'priya-sharma-cv.txt', { type: 'text/plain' }));
}

$('#loadSampleBtn')?.addEventListener('click', (e) => {
  e.stopPropagation();
  loadSampleDemo();
});

$('#heroSampleBtn')?.addEventListener('click', () => {
  document.querySelector('#workspace').scrollIntoView({ behavior: 'smooth' });
  setTimeout(loadSampleDemo, 300);
});

/* --------------------------- CV Rack Editor ------------------------- */
function sectionName(s) {
  return (
    {
      contact: 'Contact',
      header: 'Header',
      summary: 'Summary',
      education: 'Education',
      experience: 'Experience',
      projects: 'Projects',
      skills: 'Skills',
      certifications: 'Certifications',
      extracurricular: 'Extracurricular',
      links: 'Links',
    }[s] || s
  );
}

function findBullet(id) {
  if (!state.cv) return null;
  for (const b of state.cv.blocks) {
    const bu = b.bullets.find((x) => x.id === id);
    if (bu) return bu;
  }
  return null;
}

function renderCv() {
  const host = $('#cvEditor');
  if (!state.cv || !state.cv.blocks.length) {
    host.innerHTML = '<p class="empty-state">No sections on the CV rack yet.</p>';
    return;
  }

  const heatByBlock = {};
  if (state.result?.heatmap) {
    for (const z of state.result.heatmap) heatByBlock[z.blockId] = z;
  }

  host.innerHTML = '';
  for (const b of state.cv.blocks) {
    const blockEl = document.createElement('div');
    blockEl.className = 'block';
    blockEl.dataset.blockId = b.id;

    const h = heatByBlock[b.id];
    const heatText = h ? `<span class="heat-inline heat-${h.verdict}">${h.verdict} · ${h.attentionPct}%</span>` : '';

    let inner = `
      <div class="block-head">
        <div class="block-head-left">
          <b>${esc(sectionName(b.section))}</b>
          ${heatText}
        </div>
        <div class="block-actions">
          <button type="button" class="btn-tiny" data-add-bullet="${b.id}">+ Bullet</button>
          <button type="button" class="btn-tiny" data-del-block="${b.id}">Remove</button>
        </div>
      </div>`;

    if (b.title !== undefined && b.title !== '') {
      inner += `<div class="block-title" contenteditable="true" spellcheck="false" data-edit-title="${b.id}">${esc(b.title)}</div>`;
    }
    if (b.text !== undefined && (b.text !== '' || b.section === 'skills' || b.section === 'contact' || b.section === 'summary')) {
      inner += `<div class="block-text" contenteditable="true" spellcheck="false" data-edit-text="${b.id}">${esc(b.text)}</div>`;
    }

    for (const bu of b.bullets) {
      const scorable = ['projects', 'experience', 'extracurricular'].includes(b.section);
      const imp = scorable ? bu.impact : 'ok';
      const markCls =
        imp === 'ok'
          ? ''
          : imp === 'edited' || imp === 'updated'
            ? ' mark-updated'
            : ` mark-${imp}`;

      const statusLabel = !scorable
        ? ''
        : imp === 'ok' || imp === 'edited' || imp === 'updated'
          ? '<span class="bullet-status t-ok">Solid</span>'
          : imp === 'no-metric'
            ? '<span class="bullet-status t-warn">Needs Metric</span>'
            : '<span class="bullet-status t-bad">Weak Opener</span>';

      inner += `
        <div class="bullet${markCls}" data-bullet="${bu.id}">
          <div class="bullet-text" contenteditable="true" spellcheck="false">${esc(bu.text)}</div>
          <div class="bullet-meta">
            ${statusLabel}
            <button type="button" class="btn-tiny" data-del-bullet="${bu.id}" title="Remove bullet">×</button>
          </div>
        </div>`;
    }

    blockEl.innerHTML = inner;
    host.appendChild(blockEl);
  }

  // Inline editing sync
  $$('#cvEditor [data-edit-title]').forEach((el) => {
    el.addEventListener('blur', () => {
      const b = state.cv.blocks.find((x) => x.id === el.dataset.editTitle);
      if (b) b.title = el.textContent.trim();
    });
  });

  $$('#cvEditor [data-edit-text]').forEach((el) => {
    el.addEventListener('blur', () => {
      const b = state.cv.blocks.find((x) => x.id === el.dataset.editText);
      if (b) b.text = el.textContent.trim();
    });
  });

  $$('#cvEditor .bullet-text').forEach((el) => {
    el.addEventListener('blur', () => {
      const bu = findBullet(el.closest('.bullet').dataset.bullet);
      const next = el.textContent.trim();
      if (bu && bu.text !== next) {
        bu.text = next;
        bu.impact = 'edited';
        toast('Bullet updated — re-run analysis to update score.');
      }
    });
  });

  // Add / delete controls
  $$('#cvEditor [data-add-bullet]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const b = state.cv.blocks.find((x) => x.id === btn.dataset.addBullet);
      if (!b) return;
      const id = `${b.id}-bu${Date.now().toString(36)}`;
      b.bullets.push({
        id,
        text: 'Built [feature] using [tool], serving [real metric]',
        impact: 'edited',
        weakOpener: null,
        hasMetric: false,
        startsWithAction: true,
        tech: [],
        words: 7,
      });
      renderCv();
    });
  });

  $$('#cvEditor [data-del-block]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.cv.blocks = state.cv.blocks.filter((x) => x.id !== btn.dataset.delBlock);
      renderCv();
    });
  });

  $$('#cvEditor [data-del-bullet]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const bid = btn.dataset.delBullet;
      for (const b of state.cv.blocks) {
        b.bullets = b.bullets.filter((x) => x.id !== bid);
      }
      renderCv();
    });
  });
}

$('#addBlockBtn').addEventListener('click', () => {
  if (!state.cv) {
    state.cv = { blocks: [], meta: { sections: [], bulletCount: 0, githubUrls: [], email: null, phone: null, hasPhotoHint: false, pageEstimate: 1 } };
  }
  const id = 'b-custom-' + Date.now().toString(36);
  state.cv.blocks.push({
    id,
    section: 'projects',
    title: 'New Project — Click to Edit Title',
    text: '',
    bullets: [
      {
        id: `${id}-bu0`,
        text: 'Engineered [system/module] to solve [problem] with [measurable scope]',
        impact: 'edited',
        weakOpener: null,
        hasMetric: false,
        startsWithAction: true,
        tech: [],
        words: 9,
      },
    ],
  });
  renderCv();
  toast('Added new section to CV rack.');
});

/* ------------------------------ Tabs & Market ----------------------- */
function openTab(name) {
  $$('#tabs .tab').forEach((t) => {
    const active = t.dataset.tab === name;
    t.classList.toggle('active', active);
    t.setAttribute('aria-selected', String(active));
  });
  $$('#tabPanels .tab-panel').forEach((p) => p.classList.toggle('active', p.dataset.panel === name));
}

$$('#tabs .tab').forEach((t) => t.addEventListener('click', () => openTab(t.dataset.tab)));
$$('[data-goto-tab]').forEach((b) =>
  b.addEventListener('click', () => {
    openTab(b.dataset.gotoTab);
    document.querySelector('#workspace').scrollIntoView({ behavior: 'smooth' });
  })
);

$$('#marketToggle input').forEach((r) =>
  r.addEventListener('change', () => {
    state.market = document.querySelector('#marketToggle input:checked').value;
    const labels = { us: 'US Tech', eu: 'EU / Germany', local: 'Local Corporate' };
    toast(`Market ruleset: ${labels[state.market]}`);
  })
);

/* ----------------------------- Live SSE Analysis -------------------- */
const analyzeBtn = $('#analyzeBtn');
analyzeBtn.addEventListener('click', runAnalysis);

async function runAnalysis() {
  if (!state.cv || !state.cv.blocks.length) {
    toast('Upload a CV or load the sample student CV first.');
    return;
  }
  const jd = $('#jdInput').value;
  analyzeBtn.disabled = true;
  setProgress(6, 'Initializing analysis stream…');

  try {
    const res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cv: state.cv, jd, market: state.market }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `HTTP ${res.status}`);
    }
    await readSSE(res, handleAnalysisEvent);
  } catch (err) {
    toast('Analysis failed: ' + err.message);
    setProgress(0, 'Error');
  } finally {
    analyzeBtn.disabled = false;
  }
}

async function readSSE(res, onEvent) {
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const parts = buf.split('\n\n');
    buf = parts.pop() || '';
    for (const part of parts) {
      let ev = 'message';
      let data = '';
      for (const line of part.split('\n')) {
        if (line.startsWith('event: ')) ev = line.slice(7).trim();
        else if (line.startsWith('data: ')) data += line.slice(6);
      }
      if (data) onEvent(ev, JSON.parse(data));
    }
  }
}

function handleAnalysisEvent(ev, data) {
  if (ev === 'progress') {
    setProgress(data.pct, data.stage);
  } else if (ev === 'result') {
    state.result = data;
    renderResult(data);
    toast(`Analysis complete · Score ${data.score.total}/100`);
  } else if (ev === 'done') {
    setProgress(100, 'Complete');
  } else if (ev === 'error') {
    toast('Engine error: ' + data.message);
  }
}

function setProgress(pct, stage) {
  $('#progressBar').style.width = `${pct}%`;
  $('#progressStage').textContent = stage || '';
}

/* --------------------------- Result Rendering ----------------------- */
function renderResult(r) {
  renderScore(r.score, r.provider, r.market);
  renderSemantics(r.semanticTransfers || []);
  renderHeatmapDual(r.heatmap || []);
  renderCv();
  renderSuggestions(r.suggestions || []);
  renderRoadmap(r.roadmap || {});
  renderInterview(r.interview || []);
  openTab('score');
}

function renderScore(sc, provider, market) {
  const num = $('#scoreNum');
  const fill = $('#gaugeFill');
  const total = sc.total || 0;

  requestAnimationFrame(() => {
    fill.style.strokeDashoffset = 264 - 264 * (total / 100);
    fill.style.stroke = total >= 75 ? 'var(--ok)' : total >= 50 ? 'var(--orange)' : 'var(--bad)';
    animateNum(num, total);
  });

  const verdict = total >= 75 ? 'Interview Ready' : total >= 50 ? 'Solid Foundation — Refine Bullets' : 'Needs Calibration';
  $('#scoreLabel').textContent = `${verdict} · ${market || 'US Tech'}`;

  const host = $('#scoreBreakdown');
  host.innerHTML = '';
  for (const bd of sc.breakdown) {
    const row = document.createElement('div');
    row.className = 'bd-row';
    row.innerHTML = `
      <b>${esc(bd.label)}</b>
      <div class="bd-track"><div class="bd-fill" data-w="${(bd.score / bd.max) * 100}"></div></div>
      <span class="bd-num">${bd.score}/${bd.max}</span>
      <span class="bd-detail">${esc(bd.detail)}</span>`;
    host.appendChild(row);
  }
  requestAnimationFrame(() =>
    $$('#scoreBreakdown .bd-fill').forEach((f) => {
      f.style.width = `${f.dataset.w}%`;
    })
  );

  if (provider) {
    const note = document.createElement('p');
    note.className = 'panel-note';
    note.style.marginTop = '6px';
    note.style.marginBottom = '0';
    note.textContent = `Evaluated by ${provider === 'groq' ? 'Groq AI + Taxonomy' : provider === 'gemini' ? 'Gemini AI + Taxonomy' : '24-Domain Deterministic Taxonomy'}.`;
    host.appendChild(note);
  }
}

function animateNum(el, target) {
  const start = parseInt(el.textContent, 10) || 0;
  const t0 = performance.now();
  const dur = 800;
  const tick = (t) => {
    const k = Math.min(1, (t - t0) / dur);
    el.textContent = String(Math.round(start + (target - start) * (1 - Math.pow(1 - k, 3))));
    if (k < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function renderSemantics(transfers) {
  const host = $('#semanticList');
  if (!transfers.length) {
    host.innerHTML = '<p class="empty-state">No transferable academic-to-industry bridges detected yet. Add project or coursework details.</p>';
    return;
  }
  host.innerHTML = '';
  for (const t of transfers) {
    const el = document.createElement('div');
    el.className = 'sem-item';
    el.innerHTML = `
      <div class="sem-flow">
        <span>${esc(t.academicEvidence)}</span>
        <span class="sem-arrow" aria-hidden="true">→</span>
        <span class="orange">${esc(t.industrySkill)}</span>
        <span class="sem-conf">${esc(t.confidence || 'high')} confidence</span>
      </div>
      <p class="sem-why">${esc(t.explanation)}</p>`;
    host.appendChild(el);
  }
}

function renderHeatmapDual(zones) {
  const host = $('#heatmapDual');
  if (!zones.length) {
    host.innerHTML = '<p class="empty-state">Run an analysis to compute the 6-second eye-scan heatmap.</p>';
    return;
  }
  host.innerHTML = '';
  for (const z of zones) {
    const card = document.createElement('div');
    card.className = 'hm-card';
    card.dataset.verdict = z.verdict;
    card.innerHTML = `
      <div class="hm-card-top">
        <strong>#${z.rank} ${esc(sectionName(z.section))}</strong>
        <span class="hm-verdict hm-verdict-${z.verdict}">${z.verdict} · ${z.attentionPct}%</span>
      </div>
      <div class="hm-bar"><i data-w="${Math.min(100, z.attentionPct * 2.4)}"></i></div>
      <p class="hm-note">${esc(z.note || '')}</p>`;
    host.appendChild(card);
  }
  requestAnimationFrame(() =>
    $$('#heatmapDual .hm-bar i').forEach((i) => {
      i.style.width = `${i.dataset.w}%`;
    })
  );
}

/* --------------------------- Suggestions ---------------------------- */
function renderSuggestions(list) {
  $('#suggCount').textContent = list.length ? `(${list.length})` : '';
  const host = $('#suggestionList');
  host.innerHTML = '';
  if (!list.length) {
    host.innerHTML = '<p class="empty-state">No urgent fixes detected. Your CV bullets are concise and quantified.</p>';
    return;
  }
  for (const s of list) host.appendChild(suggestionCard(s));
}

function suggestionCard(s) {
  const card = document.createElement('div');
  card.className = `sugg-card sev-${s.severity}`;
  card.dataset.sid = s.id;

  const sevText = s.severity === 'high' ? 'High Priority' : s.severity === 'med' ? 'Medium' : 'Semantic Tip';

  let inner = `
    <div class="sugg-top">
      <h5>${esc(s.title)}</h5>
      <span class="sugg-sev">${sevText}</span>
    </div>`;

  if (s.before) inner += `<div class="sugg-diff before">${esc(s.before)}</div>`;
  if (s.after) inner += `<div class="sugg-diff after">${esc(s.after)}</div>`;

  if (s.kind === 'ask' && s.locked) {
    inner += `
      <div class="micro-q">
        <strong>Anti-Hallucination Question: ${esc(s.microQuestion)}</strong>
        <input type="text" placeholder="Type your real number or scope (e.g. 12 relational tables, 350 student records)">
      </div>`;
  } else if (s.locked && (s.kind === 'semantic' || s.kind === 'gap')) {
    inner += `
      <div class="micro-q">
        <strong>Verification Check</strong>
        <p style="font-size:12px;color:var(--silver)">${esc(s.microQuestion)}</p>
      </div>`;
  }

  inner += `
    <div class="inline-tweak-box" hidden>
      <textarea></textarea>
      <button type="button" class="act act-accept" data-act="save-tweak">Apply Tweak</button>
      <button type="button" class="act act-reject" data-act="cancel-tweak">Cancel</button>
    </div>
    <p class="sugg-why">${esc(s.why)}</p>
    <div class="sugg-actions">
      ${s.locked ? '' : '<button type="button" class="act act-accept" data-act="accept">Accept</button>'}
      <button type="button" class="act act-reject" data-act="reject">Reject</button>
      ${
        s.locked
          ? '<button type="button" class="act act-apply" data-act="apply-locked">' + (s.kind === 'ask' ? 'Rewrite with My Fact' : s.kind === 'semantic' ? 'Add to Skills' : 'View Gap Roadmap') + '</button>'
          : '<button type="button" class="act act-apply" data-act="tweak">Tweak</button>'
      }
    </div>`;

  card.innerHTML = inner;

  card.querySelector('[data-act="reject"]').addEventListener('click', () => {
    card.classList.add('applied');
    toast('Suggestion dismissed');
  });

  const acceptBtn = card.querySelector('[data-act="accept"]');
  if (acceptBtn) {
    acceptBtn.addEventListener('click', () => {
      const bu = findBullet(s.bulletId);
      if (bu && s.after) {
        bu.text = s.after;
        bu.impact = 'updated';
      }
      renderCv();
      card.classList.add('applied');
      toast('Updated CV rack live — re-run analysis to refresh score.');
    });
  }

  const tweakBtn = card.querySelector('[data-act="tweak"]');
  const tweakBox = card.querySelector('.inline-tweak-box');
  if (tweakBtn && tweakBox) {
    const textarea = tweakBox.querySelector('textarea');
    tweakBtn.addEventListener('click', () => {
      const bu = findBullet(s.bulletId);
      textarea.value = s.after || bu?.text || s.before || '';
      tweakBox.hidden = false;
      textarea.focus();
    });
    card.querySelector('[data-act="cancel-tweak"]').addEventListener('click', () => {
      tweakBox.hidden = true;
    });
    card.querySelector('[data-act="save-tweak"]').addEventListener('click', () => {
      const edited = textarea.value.trim();
      if (!edited) return;
      const bu = findBullet(s.bulletId);
      if (bu) {
        bu.text = edited;
        bu.impact = 'updated';
        renderCv();
      }
      tweakBox.hidden = true;
      card.classList.add('applied');
      toast('Applied custom tweak live.');
    });
  }

  const applyLocked = card.querySelector('[data-act="apply-locked"]');
  if (applyLocked) {
    applyLocked.addEventListener('click', async () => {
      if (s.kind === 'ask') {
        const input = card.querySelector('.micro-q input');
        const answer = input?.value.trim();
        if (!answer) {
          toast('Enter your real metric or scope first.');
          input?.focus();
          return;
        }
        applyLocked.disabled = true;
        try {
          const res = await fetch('/api/rewrite', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: s.before,
              answer,
              jd: $('#jdInput').value,
            }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Rewrite failed');
          const bu = findBullet(s.bulletId);
          if (bu) {
            bu.text = data.rewritten;
            bu.impact = 'updated';
          }
          renderCv();
          card.classList.add('applied');
          toast('Rewritten using only your verified fact.');
        } catch (err) {
          toast(err.message);
        } finally {
          applyLocked.disabled = false;
        }
      } else if (s.kind === 'semantic') {
        const term = s.before.includes('→') ? s.before.split('→')[1].trim() : s.before;
        let sk = state.cv?.blocks.find((b) => b.section === 'skills');
        if (!sk && state.cv) {
          sk = { id: 'b-skills-' + Date.now(), section: 'skills', text: '', bullets: [] };
          state.cv.blocks.push(sk);
        }
        if (sk) {
          sk.text = sk.text ? `${sk.text}, ${term}` : term;
          renderCv();
        }
        card.classList.add('applied');
        toast(`Added "${term}" to Skills block.`);
      } else {
        openTab('roadmap');
        toast('Opened 2-Week Gap Roadmap.');
      }
    });
  }

  return card;
}

/* ----------------------------- ATS Raw View ------------------------- */
function renderAts() {
  if (!state.ats) return;
  $('#atsRaw').textContent = state.ats.raw;
  const host = $('#atsTraps');
  host.innerHTML = '';
  for (const t of (state.ats.traps || []).slice(0, 12)) {
    const li = document.createElement('li');
    if (t.type === 'clean') li.className = 'clean';
    li.textContent = t.detail;
    host.appendChild(li);
  }
}

/* ----------------------------- GitHub Audit ------------------------- */
$('#ghBtn')?.addEventListener('click', runGithubAudit);
$('#ghInput')?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') runGithubAudit();
});

async function runGithubAudit() {
  const host = $('#ghResult');
  const manual = $('#ghInput').value.trim();
  const urls = [...new Set([manual, ...(state.cv?.meta?.githubUrls || [])].filter(Boolean))];
  if (!urls.length) {
    host.innerHTML = '<p class="gh-error">Enter a github.com URL or upload a CV containing GitHub links.</p>';
    return;
  }

  const cvText = state.cv
    ? state.cv.blocks.map((b) => `${b.title || ''} ${b.text || ''} ${b.bullets.map((x) => x.text).join(' ')}`).join(' ')
    : '';

  host.innerHTML = '<p class="panel-note">Querying GitHub REST API…</p>';
  const cards = [];
  for (const u of urls.slice(0, 3)) {
    try {
      const res = await fetch('/api/github-audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: u, cvText }),
      });
      const data = await res.json();
      cards.push(data.ok ? ghCard(data, u) : `<div class="gh-error">${esc(data.error)}</div>`);
    } catch (err) {
      cards.push(`<div class="gh-error">Audit failed: ${esc(err.message)}</div>`);
    }
  }
  host.innerHTML = cards.join('');

  $$('#ghResult [data-add-stack]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const stack = btn.dataset.addStack;
      if (!state.cv) {
        toast('Load a CV first to add skills.');
        return;
      }
      let sk = state.cv.blocks.find((b) => b.section === 'skills');
      if (!sk) {
        sk = { id: 'b-skills-' + Date.now(), section: 'skills', text: '', bullets: [] };
        state.cv.blocks.push(sk);
      }
      sk.text = sk.text ? `${sk.text}, ${stack}` : stack;
      renderCv();
      btn.disabled = true;
      btn.textContent = 'Added to CV';
      toast(`Added ${stack} to CV Skills.`);
    });
  });
}

function ghCard(d, sourceUrl) {
  if (d.type === 'profile') {
    const suggestHtml = d.suggestAdd?.length
      ? `<div class="gh-suggest">
           <span>Unclaimed repo languages: ${esc(d.suggestAdd.join(', '))}</span>
           <button type="button" class="btn-mini" data-add-stack="${esc(d.suggestAdd.join(', '))}">Add to CV Skills</button>
         </div>`
      : '';
    return `
      <div class="gh-card">
        <h5>github.com/${esc(d.user)}</h5>
        <p class="gh-meta">${d.publicRepos} recent public repositories</p>
        ${d.repos
          .map(
            (r) =>
              `<div class="gh-verdict ${r.fork || !r.hasDesc ? 'bad' : ''}">${esc(r.name)} · ${esc(r.language || 'Unknown')} · ${r.stars} stars${r.fork ? ' · Fork' : ''}${r.hasDesc ? '' : ' · Missing description'}</div>`
          )
          .join('')}
        ${suggestHtml}
      </div>`;
  }

  const langStr = (d.languages || []).map((l) => `${l.name} (${l.pct}%)`).join(', ') || 'None detected';
  const suggestHtml = d.suggestAdd?.length
    ? `<div class="gh-suggest">
         <span>Unclaimed stack detected in repository: ${esc(d.suggestAdd.join(', '))}</span>
         <button type="button" class="btn-mini" data-add-stack="${esc(d.suggestAdd.join(', '))}">Add to CV Skills</button>
       </div>`
    : '';

  return `
    <div class="gh-card">
      <h5>${esc(d.user)}/${esc(d.repo)}</h5>
      <p class="gh-meta">${d.stars} stars · ${d.forks} forks · README: ${esc(d.readmeQuality)} · Last push: ${d.lastPushDaysAgo ?? '?'}d ago</p>
      <p class="gh-meta">Languages: ${esc(langStr)}</p>
      ${d.verdicts.map((v) => `<div class="gh-verdict ${v.ok ? '' : 'bad'}">${esc(v.msg)}</div>`).join('')}
      ${suggestHtml}
      <p class="gh-meta" style="margin-top:8px">Source: ${esc(sourceUrl)}</p>
    </div>`;
}

/* ------------------------------ Roadmap ----------------------------- */
function renderRoadmap(rm) {
  const host = $('#roadmapPanel');
  if (!rm.missing || !rm.missing.length) {
    host.innerHTML = '<p class="empty-state"><strong>Zero hard-skill gaps detected.</strong> Every required skill in the JD has supporting evidence on your CV.</p>';
    return;
  }

  host.innerHTML = `
    <div class="roadmap-head">
      <div class="readiness mono-num">${rm.readinessPct ?? 0}%<small>Role Readiness${rm.roleTitle ? ' · ' + esc(rm.roleTitle) : ''}</small></div>
    </div>
    <p class="gap-summary"><strong>Missing hard skills:</strong> ${esc(rm.missing.join(' · '))}</p>
    ${rm.niceToHave?.length ? `<p class="gap-summary"><strong>Nice-to-have bonus:</strong> ${esc(rm.niceToHave.join(' · '))}</p>` : ''}
    <p class="panel-note">2-week micro-project sprint per missing skill so you can build and publish real proof before applying.</p>
    ${(rm.plan || [])
      .map(
        (p) => `
      <div class="rp-card">
        <div class="rp-head">
          <h5>${esc(p.skill)}</h5>
          <span class="rp-week">Week ${p.week} Sprint</span>
        </div>
        <p class="rp-proj">${esc(p.project)}</p>
        <div class="rp-segments">
          ${(p.segments || []).map((sg) => `<div class="rp-seg"><b>Days ${sg.from}–${sg.to}</b>${esc(sg.label)}</div>`).join('')}
        </div>
      </div>`
      )
      .join('')}`;
}

/* ---------------------------- Interview Defense --------------------- */
function renderInterview(iv) {
  const host = $('#interviewPanel');
  if (!iv.length) {
    host.innerHTML = '<p class="empty-state">Add project or experience bullets and run analysis to generate interview defense drills.</p>';
    return;
  }
  host.innerHTML = '<p class="panel-note">Your 3 weakest or most ambitious CV claims and the technical, behavioral, and pressure follow-ups interviewers use to test them.</p>';
  for (const c of iv) {
    const card = document.createElement('div');
    card.className = 'iv-card';
    card.innerHTML = `
      <div class="iv-top">
        <strong>Claim #${c.rank}</strong>
        <span class="iv-sev">${esc(c.severity)} exposure</span>
      </div>
      <p class="iv-claim">"${esc(c.claim)}"</p>
      ${(c.questions || []).map((q) => `<p class="iv-q">${esc(q)}</p>`).join('')}`;
    host.appendChild(card);
  }
}

/* ------------------------- Coursework Translator -------------------- */
$('#translateBtn').addEventListener('click', async () => {
  const raw = $('#subjectInput').value;
  const subjects = raw.split(/\n|,|;/).map((s) => s.trim()).filter(Boolean);
  if (!subjects.length) {
    toast('Enter at least one university subject.');
    return;
  }

  const host = $('#courseworkOut');
  host.innerHTML = '<p class="panel-note">Translating university modules into industry bullets…</p>';
  const btn = $('#translateBtn');
  btn.disabled = true;

  try {
    const res = await fetch('/api/coursework', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subjects,
        targetRole: $('#cwRoleInput').value.trim(),
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Translation failed');
    const results = data.results || [];
    host.innerHTML = results
      .map(
        (r) => `
      <div class="cw-item">
        <div class="cw-subject">${esc(r.subject)}${r.skill ? ' · ' + esc(r.skill) : ''}</div>
        <div class="cw-bullet">${esc(r.bullet)}</div>
        <button class="btn-mini cw-copy" type="button">Add Bullet to CV Rack</button>
      </div>`
      )
      .join('');

    $$('#courseworkOut .cw-copy').forEach((copyBtn, i) =>
      copyBtn.addEventListener('click', () => {
        if (!state.cv) {
          toast('Load or upload a CV in the Workspace first.');
          return;
        }
        let proj = state.cv.blocks.find((b) => b.section === 'projects') || state.cv.blocks.find((b) => b.section === 'education');
        if (!proj) {
          proj = { id: 'b-cw-' + Date.now(), section: 'projects', title: 'Academic Coursework & Projects', text: '', bullets: [] };
          state.cv.blocks.push(proj);
        }
        proj.bullets.push({
          id: `${proj.id}-bu${Date.now().toString(36)}`,
          text: results[i].bullet,
          impact: 'updated',
          weakOpener: null,
          hasMetric: false,
          startsWithAction: true,
          tech: [],
          words: results[i].bullet.split(/\s+/).length,
        });
        renderCv();
        copyBtn.disabled = true;
        copyBtn.textContent = 'Added to CV';
        toast('Added coursework bullet to CV rack.');
      })
    );
  } catch (err) {
    host.innerHTML = `<div class="gh-error">${esc(err.message)}</div>`;
  } finally {
    btn.disabled = false;
  }
});

/* --------------------------- Save / Download / Print ---------------- */
$('#saveBtn')?.addEventListener('click', async () => {
  if (!state.cv) {
    toast('Upload or load a CV first.');
    return;
  }
  const title = state.filename || state.cv.blocks[0]?.text?.slice(0, 32) || 'CV Snapshot';
  const res = await fetch('/api/sessions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title,
      market: state.market,
      score: state.result?.score?.total ?? 0,
      cv: state.cv,
      jd: $('#jdInput').value,
      result: state.result,
    }),
  });
  const data = await res.json();
  await refreshSessions();
  toast('Saved snapshot: ' + data.id);
});

$('#downloadTxtBtn').addEventListener('click', () => {
  if (!state.cv) {
    toast('Upload or load a CV first.');
    return;
  }
  const lines = [];
  for (const b of state.cv.blocks) {
    lines.push(sectionName(b.section).toUpperCase());
    if (b.title) lines.push(b.title);
    if (b.text) lines.push(b.text);
    for (const bu of b.bullets) lines.push(`- ${bu.text}`);
    lines.push('');
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/plain' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'ai-resume-analyzer-cv.txt';
  a.click();
  URL.revokeObjectURL(a.href);
  toast('Downloaded clean ATS plain-text CV');
});

$('#printBtn').addEventListener('click', () => {
  if (!state.cv) {
    toast('Upload or load a CV before exporting PDF.');
    return;
  }
  toast('Opening ATS-safe single-column print view…');
  setTimeout(() => window.print(), 300);
});

$('#ctaBtn')?.addEventListener('click', () => {
  document.querySelector('#workspace').scrollIntoView({ behavior: 'smooth' });
  setTimeout(() => fileInput.click(), 450);
});

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') runAnalysis();
});

initApp();
if (new URLSearchParams(location.search).get('sample')) setTimeout(loadSampleDemo, 400);

/* ---- FR004 Recommended Jobs + FR005 Job Alerts ---- */
$('#recommendBtn')?.addEventListener('click', async () => {
  const out = $('#jobsOut');
  if (!state.cv) { out.innerHTML = '<p class="empty-state">Please upload your CV above first (or load the Sample CV), then press this button.</p>'; return; }
  out.innerHTML = '<p class="panel-note">Matching jobs with your skills…</p>';
  try {
    const res = await fetch('/api/recommend', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cv: state.cv }) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error');
    out.innerHTML = `<p class="panel-note">Your skills: <b>${esc(data.skills.join(', '))}</b></p>` +
      data.jobs.slice(0, 6).map((j, i) => `
      <div class="cw-item">
        <div class="cw-subject">${i === 0 ? '⭐ ' : ''}${esc(j.title)} — ${esc(j.company)} · ${esc(j.location)} · ${esc(j.type)}
          <span style="float:right;font-size:1.3rem">${j.matchScore}% match</span></div>
        <div class="cw-bullet">${esc(j.description)}</div>
        <div class="gh-meta">✓ Matched skills: ${esc(j.matched.join(', ') || 'none')}${j.missing.length ? '<br>✗ Missing: ' + esc(j.missing.join(', ')) : ''}</div>
      </div>`).join('');
  } catch (err) { out.innerHTML = `<div class="gh-error">${esc(err.message)}</div>`; }
});
$('#alertBtn')?.addEventListener('click', async () => {
  const msg = $('#alertMsg');
  if (!state.cv) { msg.textContent = 'Please upload your CV above first.'; return; }
  try {
    const res = await fetch('/api/alerts', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: $('#alertEmail').value, cv: state.cv }) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error');
    msg.style.color = 'var(--ok)'; msg.textContent = data.message;
    const notes = await (await fetch('/api/notifications?email=' + encodeURIComponent($('#alertEmail').value))).json();
    $('#notesOut').innerHTML = notes.length
      ? notes.map(n => `<div class="gh-verdict">🔔 ${esc(n.message)}</div>`).join('')
      : '<p class="panel-note">No notifications yet. When a matching job arrives, it will appear here.</p>';
  } catch (err) { msg.style.color = 'var(--bad)'; msg.textContent = err.message; }
});
