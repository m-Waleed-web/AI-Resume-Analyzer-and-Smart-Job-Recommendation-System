// ChatGPT-style CV Assistant: chat + CV upload, CV-related answers only.
const box = document.getElementById('chatBox');
const form = document.getElementById('chatForm');
const input = document.getElementById('chatInput');
const welcome = document.getElementById('welcome');
const chip = document.getElementById('cvChip');
const history = [];
let cvContext = null;
let lang = localStorage.getItem('assistantLang') || 'en'; // { filename, sections, text }

function addMsg(text, who) {
  welcome.style.display = 'none';
  const div = document.createElement('div');
  div.className = 'msg ' + who;
  div.textContent = text;
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
  return div;
}

async function ask(message) {
  addMsg(message, 'user');
  history.push({ role: 'user', content: message });
  const waiting = addMsg('Thinking…', 'bot');
  try {
    const res = await fetch('/api/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, history: history.slice(-6), cv: cvContext, lang }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error');
    waiting.textContent = data.reply;
    history.push({ role: 'assistant', content: data.reply });
  } catch (err) {
    waiting.textContent = 'Sorry, I could not reply (' + err.message + '). Please try again.';
  }
  box.scrollTop = box.scrollHeight;
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const message = input.value.trim();
  if (!message) return;
  input.value = '';
  ask(message);
});

document.querySelectorAll('.quick button').forEach((btn) => {
  btn.addEventListener('click', () => ask(btn.textContent.trim()));
});

// CV upload inside the assistant
document.getElementById('cvFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  chip.hidden = false;
  chip.textContent = '📄 Reading ' + file.name + '…';
  const fd = new FormData();
  fd.append('cv', file);
  try {
    const res = await fetch('/api/parse', { method: 'POST', body: fd });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not read this file.');
    const text = data.cv.blocks
      .map((b) => b.title + ' ' + b.text + ' ' + b.bullets.map((x) => x.text).join(' '))
      .join('\n');
    cvContext = { filename: file.name, sections: data.cv.meta.sections, text: text.slice(0, 6000) };
    chip.textContent = '📄 ' + file.name + ' — CV loaded. Now ask me anything about it.';
    addMsg(
      'Your CV is loaded (' + file.name + '). I found these sections: ' +
        data.cv.meta.sections.join(', ') +
        '. Ask me about your skills, weak lines, missing sections, suitable jobs, or interview questions.',
      'bot'
    );
  } catch (err) {
    chip.textContent = '⚠ ' + err.message;
  }
  e.target.value = '';
});

// EN / Roman Urdu toggle
const UI = {
  en: {
    title: 'How can I help with your CV?',
    sub: 'Upload your CV and ask anything about it — score, skills, weak lines, jobs or interview prep. I only answer CV-related questions.',
    placeholder: 'Ask about your CV…',
    note: 'Assistant only answers questions related to your CV, jobs and interviews.',
    quick: ['How can I improve my CV?', 'What is ATS?', 'What should a student CV contain?', 'How do I prepare for an interview?'],
  },
  ur: {
    title: 'Main tumhare CV mein kaise madad karun?',
    sub: 'Apna CV upload karo aur us ke baare mein kuch bhi poochho — score, skills, kamzor lines, jobs ya interview ki tayyari. Main sirf CV se related jawab deta hoon.',
    placeholder: 'Apne CV ke baare mein poochho…',
    note: 'Assistant sirf CV, jobs aur interview se related sawalon ke jawab deta hai.',
    quick: ['Mera CV kaise behtar ho?', 'ATS kya hota hai?', 'Student ke CV mein kya hona chahiye?', 'Interview ki tayyari kaise karun?'],
  },
};
function setLang(next) {
  lang = next;
  localStorage.setItem('assistantLang', lang);
  document.getElementById('langEn').classList.toggle('active', lang === 'en');
  document.getElementById('langUr').classList.toggle('active', lang === 'ur');
  const t = UI[lang];
  document.querySelector('.chat-welcome h1').textContent = t.title;
  document.querySelector('.chat-welcome p').textContent = t.sub;
  input.placeholder = t.placeholder;
  document.querySelector('.chat-note').textContent = t.note;
  document.querySelectorAll('.quick button').forEach((b, i) => { b.textContent = t.quick[i]; });
}
document.getElementById('langEn').addEventListener('click', () => setLang('en'));
document.getElementById('langUr').addEventListener('click', () => setLang('ur'));
setLang(lang);
