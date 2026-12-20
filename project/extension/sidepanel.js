// AI Resume Analyzer side panel
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

chrome.storage.local.get(['cv'], (data) => {
  $('cv').value = data.cv || '';
});
['cv'].forEach((id) =>
  $(id).addEventListener('input', () => chrome.storage.local.set({ [id]: $(id).value }))
);

function showJobs(jobs) {
  $('results').innerHTML = jobs.slice(0, 8).map((j, i) => `
    <div class="job">
      <b>${i === 0 ? '⭐ ' : ''}${esc(j.title)}</b>
      <span class="score">${j.matchScore}% match</span>
      <div class="meta">${esc(j.company)} · ${esc(j.location || '')} · ${esc(j.type || '')}</div>
      <div class="meta">✓ ${esc((j.matched || []).join(', ') || 'No matched skills')}</div>
      ${j.missing && j.missing.length ? `<div class="meta">✗ Missing: ${esc(j.missing.join(', '))}</div>` : ''}
    </div>`).join('');
}

$('recommend').addEventListener('click', () => {
  const text = $('cv').value.trim();
  if (!text) { $('status').textContent = 'Upload your CV first.'; return; }
  const data = rankJobs(text, BUILTIN_JOBS);
  $('status').innerHTML = '<b>💡 Suggestion:</b> ' + esc(data.suggestion) +
    '<br>Your skills: ' + esc(data.skills.join(', '));
  showJobs(data.jobs);
});

// Read the jobs visible on the current screen (job cards / listings).
function extractJobsFromScreen() {
  const seen = new Set();
  const jobs = [];
  const cards = document.querySelectorAll(
    'article, li, [class*="job"], [class*="Job"], [class*="card"], [class*="listing"], [data-job], tr'
  );
  cards.forEach((el) => {
    const text = (el.innerText || '').trim();
    if (text.length < 30 || text.length > 2500) return;
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return;
    const title = lines[0].slice(0, 90);
    if (seen.has(title.toLowerCase())) return;
    seen.add(title.toLowerCase());
    const link = el.querySelector('a[href]');
    jobs.push({
      title,
      company: lines[1] ? lines[1].slice(0, 60) : '',
      location: (lines.find((l) => /lahore|karachi|islamabad|remote|pakistan|bahawalpur|multan|faisalabad/i.test(l)) || '').slice(0, 60),
      text: text.slice(0, 1200),
      url: link ? link.href : location.href,
    });
  });
  // Fallback: whole page as one job (single job detail page)
  if (!jobs.length) {
    jobs.push({ title: document.title.slice(0, 90), company: '', location: '',
                text: document.body.innerText.slice(0, 4000), url: location.href });
  }
  return jobs.slice(0, 30);
}

$('analyze').addEventListener('click', async () => {
  const text = $('cv').value.trim();
  if (!text) { $('status').textContent = 'Upload your CV first.'; return; }
  $('status').textContent = 'Analyzing your screen and matching jobs with your CV…';
  $('results').innerHTML = '';
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const [{ result: jobs }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: extractJobsFromScreen,
    });
    const data = rankJobs(text, jobs);
    $('status').innerHTML = '<b>💡 Suggestion:</b> ' + esc(data.suggestion) +
      '<br><span style="color:#9aa3b5">Your CV skills: ' + esc(data.skills.join(', ') || 'none detected — please re-upload your CV') + '</span>';
    showJobs(data.jobs);
  } catch (err) {
    $('status').textContent = 'Could not analyze this screen. (' + err.message + ')';
  }
});

// ---- Upload Your CV: parse PDF / DOCX / TXT inside the extension ----
async function inflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function inflateRaw(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
const decode = (bytes) => new TextDecoder('utf-8', { fatal: false }).decode(bytes);

async function parseDocx(buffer) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  // find End of Central Directory
  let eocd = -1;
  for (let i = bytes.length - 22; i >= 0; i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Invalid DOCX file');
  const count = view.getUint16(eocd + 10, true);
  let off = view.getUint32(eocd + 16, true);
  for (let n = 0; n < count; n++) {
    const method = view.getUint16(off + 10, true);
    const compSize = view.getUint32(off + 20, true);
    const nameLen = view.getUint16(off + 28, true);
    const extraLen = view.getUint16(off + 30, true);
    const commentLen = view.getUint16(off + 32, true);
    const localOff = view.getUint32(off + 42, true);
    const name = decode(bytes.slice(off + 46, off + 46 + nameLen));
    if (name === 'word/document.xml') {
      const lNameLen = view.getUint16(localOff + 26, true);
      const lExtraLen = view.getUint16(localOff + 28, true);
      const start = localOff + 30 + lNameLen + lExtraLen;
      const comp = bytes.slice(start, start + compSize);
      const xml = decode(method === 8 ? await inflateRaw(comp) : comp);
      return xml.replace(/<w:p[ >][\s\S]*?<\/w:p>/g, (p) =>
        [...p.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((m) => m[1]).join(' ') + '\n')
        .replace(/<[^>]+>/g, ' ');
    }
    off += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error('No text found in DOCX');
}

async function parsePdf(buffer) {
  const bytes = new Uint8Array(buffer);
  const raw = decode(bytes);
  let text = '';
  const unescapePdf = (str) => str
    .replace(/\\([0-7]{1,3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)))
    .replace(/\\([()\\])/g, '$1').replace(/\\n/g, '\n').replace(/\\r/g, ' ');
  const hexToText = (hex) => {
    hex = hex.replace(/\s/g, '');
    if (hex.length % 2) hex += '0';
    let out = '';
    for (let i = 0; i < hex.length; i += 2) {
      const code = parseInt(hex.slice(i, i + 2), 16);
      if (code >= 32 && code < 127) out += String.fromCharCode(code);
    }
    // UTF-16BE text (00xx pairs) fallback
    if (out.length < hex.length / 6) {
      out = '';
      for (let i = 0; i + 3 < hex.length; i += 4) {
        const code = parseInt(hex.slice(i, i + 4), 16);
        if (code >= 32 && code < 0x3000) out += String.fromCharCode(code);
      }
    }
    return out;
  };
  const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let m;
  while ((m = streamRe.exec(raw))) {
    const start = m.index + m[0].indexOf(m[1]);
    let chunk = bytes.slice(start, start + m[1].length);
    try { chunk = await inflate(chunk); } catch (e) { /* uncompressed */ }
    const content = decode(chunk);
    const pieces = [];
    // (text) Tj  and  (text) '  "
    for (const x of content.matchAll(/\(((?:\\.|[^()\\])*)\)\s*(?:Tj|'|")/g)) pieces.push(unescapePdf(x[1]));
    // [(te) 10 (xt)] TJ arrays
    for (const arr of content.matchAll(/\[([\s\S]*?)\]\s*TJ/g)) {
      const joined = [...arr[1].matchAll(/\(((?:\\.|[^()\\])*)\)/g)].map((x) => unescapePdf(x[1])).join('');
      const hexJoined = [...arr[1].matchAll(/<([0-9A-Fa-f\s]+)>/g)].map((x) => hexToText(x[1])).join('');
      if (joined) pieces.push(joined);
      if (hexJoined) pieces.push(hexJoined);
    }
    // <hex> Tj
    for (const x of content.matchAll(/<([0-9A-Fa-f\s]{4,})>\s*(?:Tj|'|")/g)) pieces.push(hexToText(x[1]));
    if (pieces.length) text += pieces.join(' ') + '\n';
  }
  if (text.replace(/\s/g, '').length < 20)
    throw new Error('Could not read this PDF. Please upload a text-based PDF, DOCX or TXT.');
  return text;
}

async function handleCvFile(file) {
  if (!file) return;
  $('status').textContent = 'Reading ' + file.name + '…';
  try {
    const buffer = await file.arrayBuffer();
    const name = file.name.toLowerCase();
    let text;
    if (name.endsWith('.docx')) text = await parseDocx(buffer);
    else if (name.endsWith('.pdf')) text = await parsePdf(buffer);
    else text = decode(new Uint8Array(buffer));
    if (!text.trim()) throw new Error('No text found in this file.');
    $('cv').value = text;
    chrome.storage.local.set({ cv: text, cvName: file.name });
    const skills = extractSkills(text);
    $('dropText').innerHTML = '✅ <b>' + esc(file.name) + '</b><br><span style="color:#9aa3b5;font-size:12px">CV loaded · click to change</span>';
    $('status').textContent = 'CV loaded. Your skills: ' + (skills.join(', ') || 'none detected') +
      '. Now open a job page and click Analyze.';
  } catch (err) {
    $('status').textContent = 'Could not read CV: ' + err.message;
  }
}
$('drop').addEventListener('click', () => $('cvFile').click());
$('cvFile').addEventListener('change', (e) => handleCvFile(e.target.files[0]));
['dragover', 'dragleave', 'drop'].forEach((ev) =>
  $('drop').addEventListener(ev, (e) => {
    e.preventDefault();
    $('drop').style.borderColor = ev === 'dragover' ? '#aebfff' : '#3a435f';
    if (ev === 'drop') handleCvFile(e.dataTransfer.files[0]);
  }));
chrome.storage.local.get(['cvName'], (data) => {
  if (data.cvName && $('cv').value)
    $('dropText').innerHTML = '✅ <b>' + esc(data.cvName) + '</b><br><span style="color:#9aa3b5;font-size:12px">CV loaded · click to change</span>';
});
