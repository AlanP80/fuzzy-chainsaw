'use strict';
const $ = (s) => document.querySelector(s);
const zEl = $('#zinny'), sprite = $('#sprite');
const chat = $('#chat'), log = $('#log'), status = $('#status');
const form = $('#form'), input = $('#input'), sendBtn = $('#sendbtn');
const keyForm = $('#keyform'), keyInput = $('#keyinput');
const voiceBtn = $('#voice');

const SCALE = 0.43;          // pixel CSS per pixel del video (≈ retina)
const REST_AFTER = 45000;    // ms di inattività prima di sdraiarsi

let chatOpen = false, busy = false, speaking = false, voiceOn = true, hasKey = false;
let bubble = null, lastActive = performance.now();
let restPhase = null;        // null | 'lie' (sdraiata sveglia) | 'nap' (pisolino)
let happy = false, replied = false;

// ---------- clip video con dissolvenza incrociata ----------
const vids = [$('#vA'), $('#vB')];
let cur = 0, curName = null, token = 0;

function show(name, { loop = true, then = null } = {}) {
  if (name === curName) return;
  const my = ++token;
  const inc = vids[1 - cur], out = vids[cur];
  inc.onended = null;
  inc.src = `../assets/video/${name}.webm`;
  inc.loop = loop;
  inc.onerror = () => { sprite.hidden = false; };
  inc.play().then(() => {
    if (my !== token) return;                       // nel frattempo è stata scelta un'altra clip
    const w = Math.round(inc.videoWidth * SCALE), h = Math.round(inc.videoHeight * SCALE);
    inc.style.width = w + 'px'; inc.style.height = h + 'px';
    zEl.style.width = w + 'px'; zEl.style.height = h + 'px';
    inc.classList.add('on'); out.classList.remove('on');
    setTimeout(() => { if (my === token) out.pause(); }, 520);
    cur = 1 - cur; curName = name;
    if (!loop && then) inc.onended = () => { if (my === token) then(); };
    if (chatOpen) placeChat();
  }).catch(() => { sprite.hidden = false; });
}

// sceglie la clip giusta in base allo stato
function refresh() {
  if (restPhase === 'nap') return show('pisolino');
  if (restPhase === 'lie') return show('birichina', { loop: false, then: () => { restPhase = 'nap'; refresh(); } });
  if (busy || speaking) return show('parla');
  if (happy) return show('felice', { loop: false, then: () => { happy = false; refresh(); } });
  show('riposo');
}
function celebrate() { happy = true; refresh(); }

function wake() {
  lastActive = performance.now();
  if (restPhase) { restPhase = null; refresh(); }
}
setInterval(() => {
  if (!chatOpen && !restPhase && performance.now() - lastActive > REST_AFTER) { restPhase = 'lie'; refresh(); }
}, 1000);

// ---------- hit-test: il resto dello schermo resta cliccabile ----------
let ignoring = true;
function ignore(v) { if (v !== ignoring) { ignoring = v; window.zinny.ignoreMouse(v); } }
document.addEventListener('mousemove', (e) => ignore(!e.target.closest('[data-hit]')));
document.addEventListener('mouseleave', () => ignore(true));

// ---------- chat ----------
function placeChat() { chat.style.bottom = (zEl.offsetHeight + 14) + 'px'; }

function addMsg(who, text, cls = '') {
  const m = document.createElement('div');
  m.className = `msg ${who} ${cls}`.trim();
  m.textContent = text;
  log.appendChild(m);
  log.scrollTop = log.scrollHeight;
  return m;
}

function showKeyForm(show) {
  keyForm.hidden = !show; form.hidden = show;
  (show ? keyInput : input).focus();
}

async function openChat() {
  wake();
  if (chatOpen) { window.zinny.focus(); (keyForm.hidden ? input : keyInput).focus(); return; }
  chatOpen = true;
  chat.hidden = false; placeChat();
  if (!log.children.length) {
    addMsg('z', hasKey
      ? 'Eccomi! Dimmi tutto… ma che sia qualcosa di interessante, eh 😏'
      : 'Ciao, sono Zinny! Per poterti rispondere mi serve una chiave API di Anthropic. Incollala qui sotto: resta sul tuo Mac, cifrata.');
  }
  window.zinny.focus();
  showKeyForm(!hasKey);
}

function closeChat() {
  chatOpen = false; chat.hidden = true;
  speechSynthesis.cancel(); setSpeaking(false);
  lastActive = performance.now();
}

zEl.addEventListener('click', openChat);
$('#close').addEventListener('click', closeChat);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && chatOpen) closeChat(); });

voiceBtn.addEventListener('click', () => setVoice(!voiceOn));
function setVoice(on) {
  voiceOn = on; voiceBtn.textContent = on ? '🔊' : '🔇';
  if (!on) { speechSynthesis.cancel(); setSpeaking(false); }
  window.zinny.setVoice(on);
}

keyForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const r = await window.zinny.setKey(keyInput.value);
  if (!r.ok) { addMsg('z', r.text, 'err'); return; }
  keyInput.value = ''; hasKey = true; showKeyForm(false);
  addMsg('z', 'Perfetto, adesso ci siamo! Chiedimi pure qualcosa ✨');
});

window.zinny.onDelta((d) => {
  if (!bubble) return;
  bubble.classList.remove('typing');
  bubble.textContent += d;
  log.scrollTop = log.scrollHeight;
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text || busy) return;
  wake(); speechSynthesis.cancel(); happy = false; replied = false;
  input.value = '';
  addMsg('u', text);
  bubble = addMsg('z', '', 'typing');
  busy = true; sendBtn.disabled = true; status.textContent = 'sta scrivendo…';
  refresh();

  const r = await window.zinny.send(text);

  busy = false; sendBtn.disabled = false; status.textContent = 'online';
  bubble.classList.remove('typing');
  if (r.ok) {
    bubble.textContent = r.text;
    replied = true;
    speak(r.text);
    if (!voiceOn) { replied = false; celebrate(); } else refresh();
  } else {
    bubble.classList.add('err'); bubble.textContent = r.text;
    if (r.code === 'key') { hasKey = false; showKeyForm(true); }
    refresh();
  }
  bubble = null; log.scrollTop = log.scrollHeight; input.focus();
});

// ---------- voce ----------
function setSpeaking(v) {
  speaking = v;
  if (!v && replied && !busy) { replied = false; celebrate(); } else refresh();
}
function pickVoice() {
  const it = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('it'));
  const pref = ['Alice', 'Federica', 'Paola', 'Elsa', 'Carla'];
  return pref.map((n) => it.find((v) => v.name.includes(n))).find(Boolean) || it[0] || null;
}
function speak(text) {
  if (!voiceOn || !text) return;
  const u = new SpeechSynthesisUtterance(text.replace(/[\u{1F300}-\u{1FAFF}☀-➿]/gu, ''));
  u.lang = 'it-IT'; u.rate = 1.03; u.pitch = 1.1;
  const v = pickVoice(); if (v) u.voice = v;
  u.onstart = () => setSpeaking(true);
  u.onend = u.onerror = () => setSpeaking(false);
  speechSynthesis.speak(u);
}

// ---------- eventi dal menu / scorciatoia ----------
window.zinny.onOpenChat(openChat);
window.zinny.onNeedKey(() => { hasKey = false; chatOpen ? showKeyForm(true) : openChat(); });
window.zinny.onVoice((on) => { voiceOn = on; voiceBtn.textContent = on ? '🔊' : '🔇'; if (!on) { speechSynthesis.cancel(); setSpeaking(false); } });
window.zinny.onHistoryCleared(() => { log.textContent = ''; });

// ---------- avvio ----------
(async () => {
  const s = await window.zinny.state();
  hasKey = s.hasKey; voiceOn = s.voice; voiceBtn.textContent = voiceOn ? '🔊' : '🔇';
  s.history.forEach((m) => addMsg(m.role === 'user' ? 'u' : 'z', m.content));
  refresh();
})();
