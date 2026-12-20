'use strict';
const $ = (s) => document.querySelector(s);
const zEl = $('#zinny'), sprite = $('#sprite');
const chat = $('#chat'), log = $('#log'), status = $('#status');
const form = $('#form'), input = $('#input'), sendBtn = $('#sendbtn');
const keyForm = $('#keyform'), keyInput = $('#keyinput');
const voiceBtn = $('#voice');
const sizeInput = $('#size'), sizeLabel = $('#sizelabel');

const SCALE = 0.43;          // pixel CSS per pixel del video (≈ retina)
let size = 1;                // fattore di ingrandimento scelto dall'utente (1 = dimensione minima)
const REST_AFTER = 45000;    // ms di inattività prima di sdraiarsi

let chatOpen = false, busy = false, speaking = false, voiceOn = true, hasKey = false;
let bubble = null, lastActive = performance.now();
let restPhase = null;        // null | 'lie' (sdraiata sveglia) | 'nap' (pisolino)
let talkUntil = 0, talkTimer = null;   // la clip "parla" resta in onda almeno fino a talkUntil
let acting = false, nextAct = performance.now() + 20000;   // azioni extra casuali (stiracchiarsi, salutare…)
let happy = false, winking = false, replied = false, mood = null;
let pos = { right: 12, bottom: 0 };   // distanza dai bordi dello schermo
let drag = null;
let characters = [], character = null;   // personaggi disponibili e quello attivo
const has = (clip) => !!character && character.clips.includes(clip);
const base = () => `../assets/characters/${character.id}`;

// ---------- clip video con dissolvenza incrociata ----------
const vids = [$('#vA'), $('#vB')];
let cur = 0, curName = null, want = null, token = 0;

// Mostra una clip con dissolvenza. `want` è l'ultima clip richiesta (in onda o in arrivo):
// richieste ravvicinate e interrotte non lasciano mai una clip sbagliata o l'immagine di riserva.
function show(name, { loop = true, then = null } = {}) {
  if (!character) return;
  if (!has(name)) { name = 'riposo'; loop = true; then = null; }   // al personaggio manca questa clip
  if (name === want) return;
  want = name;
  const my = ++token;
  const out = vids[cur], inc = vids[1 - cur];
  inc.onended = null; inc.onerror = null;

  if (name === curName) {            // si torna alla clip già visibile: basta annullare quella in arrivo
    inc.pause();
    return;
  }

  // solo un vero errore di caricamento della clip attuale accende l'immagine di riserva
  const fail = () => { if (my === token) { want = curName; sprite.hidden = false; } };
  inc.onerror = fail;
  inc.src = `${base()}/video/${name}.webm`;
  inc.loop = loop;
  inc.play().then(() => {
    if (my !== token) return;        // nel frattempo è stata scelta un'altra clip
    const w = Math.round(inc.videoWidth * SCALE * size), h = Math.round(inc.videoHeight * SCALE * size);
    inc.style.width = w + 'px'; inc.style.height = h + 'px';
    zEl.style.width = w + 'px'; zEl.style.height = h + 'px';
    sprite.hidden = true;
    inc.classList.add('on'); out.classList.remove('on');
    setTimeout(() => { if (my === token) out.pause(); }, 520);
    cur = 1 - cur; curName = name;
    if (!loop && then) inc.onended = () => { if (my === token) then(); };
    applyPos();
  }).catch((err) => { if (err && err.name !== 'AbortError') fail(); });
}

// sceglie la clip giusta in base allo stato
function refresh() {
  if (restPhase === 'lie' && !has('birichina')) restPhase = 'nap';
  if (restPhase === 'nap') return show('pisolino');
  if (restPhase === 'lie') return show('birichina', { loop: false, then: () => { restPhase = 'nap'; refresh(); } });
  if (busy || speaking || performance.now() < talkUntil) return show('parla');
  if (winking) return show('birichina', { loop: false, then: () => { winking = false; refresh(); } });
  if (happy) return show('felice', { loop: false, then: () => { happy = false; refresh(); } });
  if (acting && has('azione')) return show('azione', { loop: false, then: () => { acting = false; nextAct = performance.now() + 30000 + Math.random() * 40000; refresh(); } });
  show('riposo');
}
// ingrandisce / rimpicciolisce il personaggio (1 = minimo)
function setSize(v) {
  size = Math.min(2.5, Math.max(1, v || 1));
  const on = vids[cur];
  if (on.videoWidth) {
    const w = Math.round(on.videoWidth * SCALE * size), h = Math.round(on.videoHeight * SCALE * size);
    for (const el of [on, zEl]) { el.style.width = w + 'px'; el.style.height = h + 'px'; }
    vids[1 - cur].style.width = w + 'px'; vids[1 - cur].style.height = h + 'px';
  }
  sizeInput.value = Math.round(size * 100); sizeLabel.textContent = Math.round(size * 100) + '%';
  applyPos();
}
function celebrate() { happy = true; refresh(); }
// reazione in base all'umore scelto da Claude per la risposta
function afterReply() {
  const m = mood; mood = null;
  if (m === 'felice' && has('felice')) celebrate();
  else if (m === 'birichina' && has('birichina')) { winking = true; refresh(); }
  else refresh();
}

function wake() {
  lastActive = performance.now();
  if (restPhase) { restPhase = null; refresh(); }
}
setInterval(() => {
  // ogni tanto, se non succede altro, fa un'azione extra
  const now = performance.now();
  if (!acting && !busy && !speaking && !restPhase && !happy && !winking && !drag && has('azione')
      && now > nextAct && now > talkUntil && now - lastActive > 6000) { acting = true; refresh(); }
  if (!chatOpen && !restPhase && has('pisolino') && performance.now() - lastActive > REST_AFTER) { acting = false; restPhase = 'lie'; refresh(); }
}, 1000);

// ---------- hit-test: il resto dello schermo resta cliccabile ----------
let ignoring = true;
function ignore(v) { if (v !== ignoring) { ignoring = v; window.zinny.ignoreMouse(v); } }
document.addEventListener('mousemove', (e) => { if (!drag) ignore(!e.target.closest('[data-hit]')); });
document.addEventListener('mouseleave', () => ignore(true));

// ---------- chat ----------
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));
// la chat sta sopra Zinny; se non c'è spazio va sotto o di lato
function placeChat() {
  if (chat.hidden) return;
  const z = zEl.getBoundingClientRect(), cw = chat.offsetWidth, ch = chat.offsetHeight;
  const M = 8, G = 14, vw = innerWidth, vh = innerHeight;
  let left = z.right - cw, top;
  if (z.top - ch - G >= M) top = z.top - ch - G;
  else if (vh - z.bottom - ch - G >= M) top = z.bottom + G;
  else { top = z.bottom - ch; left = z.left - cw - G >= M ? z.left - cw - G : z.right + G; }
  chat.style.left = clamp(left, M, vw - cw - M) + 'px';
  chat.style.top = clamp(top, M, vh - ch - M) + 'px';
}

// ---------- posizione e trascinamento ----------
function applyPos() {
  const w = zEl.offsetWidth, h = zEl.offsetHeight;
  pos.right = clamp(pos.right, 0, innerWidth - w);
  pos.bottom = clamp(pos.bottom, 0, innerHeight - h);
  zEl.style.right = pos.right + 'px';
  zEl.style.bottom = pos.bottom + 'px';
  placeChat();
}
zEl.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  zEl.setPointerCapture(e.pointerId);
  drag = { x: e.clientX, y: e.clientY, r: pos.right, b: pos.bottom, moved: false };
});
zEl.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 5) return;     // sotto soglia = è un clic
  drag.moved = true; document.body.classList.add('dragging');
  pos.right = drag.r - dx; pos.bottom = drag.b - dy;
  applyPos();
});
function endDrag(open) {
  if (!drag) return;
  const moved = drag.moved; drag = null;
  document.body.classList.remove('dragging');
  if (moved) { window.zinny.setPos({ ...pos }); wake(); } else if (open) openChat();
}
zEl.addEventListener('pointerup', () => endDrag(true));
zEl.addEventListener('pointercancel', () => endDrag(false));
addEventListener('resize', applyPos);

function addMsg(who, text, cls = '') {
  const m = document.createElement('div');
  m.className = `msg ${who} ${cls}`.trim();
  m.textContent = text;
  log.appendChild(m);
  log.scrollTop = log.scrollHeight;
  placeChat();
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

window.zinny.onMood((m) => { mood = m; });
window.zinny.onResetPos(() => { pos = { right: 12, bottom: 0 }; applyPos(); window.zinny.setPos(null); });

window.zinny.onDelta((d) => {
  if (!bubble) return;
  bubble.classList.remove('typing');
  bubble.textContent += d;
  log.scrollTop = log.scrollHeight;
  placeChat();
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text || busy) return;
  wake(); speechSynthesis.cancel(); clearTimeout(talkTimer); talkUntil = 0; acting = false; happy = false; winking = false; replied = false; mood = null;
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
    // la bocca si muove per un tempo proporzionale alla risposta (minimo ~2,5 s), anche senza voce
    talkUntil = performance.now() + Math.min(14000, Math.max(2500, r.text.length * 55));
    speak(r.text);
    if (!voiceOn) tryFinish(); else refresh();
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
  if (!v && replied) tryFinish(); else refresh();
}
// fine del discorso: solo quando la voce ha finito e il tempo minimo di "parla" è trascorso
function tryFinish() {
  if (!replied || busy || speaking) return refresh();
  const wait = talkUntil - performance.now();
  if (wait > 0) { clearTimeout(talkTimer); talkTimer = setTimeout(tryFinish, wait + 30); return refresh(); }
  replied = false; afterReply();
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
sizeInput.addEventListener('input', () => setSize(sizeInput.value / 100));
sizeInput.addEventListener('change', () => window.zinny.setSize(Math.round(size * 100)));
window.zinny.onSize((p) => setSize(p / 100));
window.zinny.onHistoryCleared(() => { log.textContent = ''; });

// ---------- personaggio attivo ----------
function applyCharacter(id) {
  const c = characters.find((x) => x.id === id) || characters[0];
  if (!c) return;
  character = c;
  $('#cname').textContent = c.name;
  $('#face').src = `${base()}/face.png`;
  input.placeholder = `Scrivi a ${c.name}…`;
  sprite.hidden = true; sprite.src = `${base()}/sprite.png`;
  restPhase = null; happy = false; winking = false; lastActive = performance.now();
  curName = null; want = null; token++;           // la nuova clip sostituisce quella vecchia con una dissolvenza
  refresh(); applyPos();
}
window.zinny.onCharacter(applyCharacter);

// ---------- avvio ----------
(async () => {
  const s = await window.zinny.state();
  hasKey = s.hasKey; voiceOn = s.voice; voiceBtn.textContent = voiceOn ? '🔊' : '🔇';
  characters = s.characters;
  size = Math.min(2.5, Math.max(1, (s.size || 100) / 100)); sizeInput.value = Math.round(size * 100); sizeLabel.textContent = Math.round(size * 100) + '%';
  if (s.pos) pos = { right: +s.pos.right || 12, bottom: +s.pos.bottom || 0 };
  s.history.forEach((m) => addMsg(m.role === 'user' ? 'u' : 'z', m.content));
  applyCharacter(s.character);
})();
