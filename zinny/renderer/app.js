'use strict';
const $ = (s) => document.querySelector(s);
const zEl = $('#zinny'), sprite = $('#sprite'), zzz = $('#zzz');
const chat = $('#chat'), log = $('#log'), status = $('#status');
const form = $('#form'), input = $('#input'), sendBtn = $('#sendbtn');
const keyForm = $('#keyform'), keyInput = $('#keyinput');
const voiceBtn = $('#voice');

const ART = { sit: '../assets/zinny-sit.png', rest: '../assets/zinny-rest.png' };
const SPEED = 70;          // px/s mentre cammina
const REST_AFTER = 45000;  // ms di inattività prima del pisolino
const rand = (a, b) => a + Math.random() * (b - a);

let x = 160, dir = 1, state = 'idle', target = 0, idleUntil = 2500, lastActive = 0;
let phase = 0, last = 0;
let chatOpen = false, busy = false, speaking = false, voiceOn = true, hasKey = false;
let bubble = null;

// ---------- pose ----------
function setPose(p) {
  const rest = p === 'rest';
  zEl.classList.toggle('rest', rest);
  zzz.hidden = !rest;
  sprite.src = rest ? ART.rest : ART.sit;
}
const width = () => zEl.getBoundingClientRect().width || 150;
const maxX = () => Math.max(0, innerWidth - width() - 10);

// ---------- ciclo di animazione ----------
function frame(t) {
  const dt = Math.min(0.05, (t - last) / 1000); last = t;
  let hop = 0, sx = 1, sy = 1;

  if (state === 'walk') {
    const d = target - x;
    dir = Math.sign(d) || dir;
    x += dir * SPEED * dt;
    phase += dt * 7.5;
    const s = Math.abs(Math.sin(phase));
    hop = s * 16;
    const land = 1 - s;                       // 1 = a terra
    sy = 1 - 0.05 * land ** 3 + 0.03 * s;     // schiaccia all'atterraggio, si allunga in volo
    sx = 1 + 0.04 * land ** 3 - 0.02 * s;
    if (Math.abs(d) < SPEED * dt + 1) { state = 'idle'; idleUntil = t + rand(2500, 6500); }
  } else {
    const slow = state === 'rest' ? 1100 : 520;
    const b = Math.sin(t / slow);
    sy = 1 + 0.012 * b; sx = 1 - 0.006 * b;   // respiro
    if (state === 'idle') {
      if (!chatOpen && t - lastActive > REST_AFTER) { state = 'rest'; setPose('rest'); }
      else if (t > idleUntil) {
        if (Math.random() < 0.7) { target = rand(0, maxX()); state = 'walk'; }
        else idleUntil = t + rand(2000, 5000);
      }
    }
  }

  if (speaking || busy) hop += Math.abs(Math.sin(t / 130)) * 3;   // "parla" saltellando piano
  x = Math.min(Math.max(x, 0), maxX());
  zEl.style.transform = `translate(${x}px, ${-hop}px)`;
  sprite.style.transform = `scale(${(dir > 0 ? -1 : 1) * sx}, ${sy})`;
  if (chatOpen) placeChat();
  requestAnimationFrame(frame);
}

function wake() {
  lastActive = performance.now();
  if (state === 'rest') { state = 'idle'; idleUntil = lastActive + 3000; setPose('sit'); }
}

// ---------- hit-test: il resto dello schermo resta cliccabile ----------
let ignoring = true;
function ignore(v) { if (v !== ignoring) { ignoring = v; window.zinny.ignoreMouse(v); } }
document.addEventListener('mousemove', (e) => ignore(!e.target.closest('[data-hit]')));
document.addEventListener('mouseleave', () => ignore(true));

// ---------- chat ----------
function placeChat() {
  const cx = x + width() / 2 - chat.offsetWidth / 2;
  chat.style.left = Math.min(Math.max(8, cx), innerWidth - chat.offsetWidth - 8) + 'px';
}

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
  chatOpen = true; state = 'idle'; idleUntil = Infinity;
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
  speechSynthesis.cancel(); speaking = false;
  state = 'idle'; idleUntil = performance.now() + 1500; lastActive = performance.now();
}

zEl.addEventListener('click', openChat);
$('#close').addEventListener('click', closeChat);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && chatOpen) closeChat(); });

voiceBtn.addEventListener('click', () => setVoice(!voiceOn));
function setVoice(on) {
  voiceOn = on; voiceBtn.textContent = on ? '🔊' : '🔇';
  if (!on) { speechSynthesis.cancel(); speaking = false; }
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
  wake(); speechSynthesis.cancel();
  input.value = '';
  addMsg('u', text);
  bubble = addMsg('z', '', 'typing');
  busy = true; sendBtn.disabled = true; status.textContent = 'sta scrivendo…';

  const r = await window.zinny.send(text);

  busy = false; sendBtn.disabled = false; status.textContent = 'online';
  if (r.ok) { bubble.classList.remove('typing'); bubble.textContent = r.text; speak(r.text); }
  else {
    bubble.classList.remove('typing'); bubble.classList.add('err'); bubble.textContent = r.text;
    if (r.code === 'key') { hasKey = false; showKeyForm(true); }
  }
  bubble = null; log.scrollTop = log.scrollHeight; input.focus();
});

// ---------- voce ----------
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
  u.onstart = () => { speaking = true; };
  u.onend = u.onerror = () => { speaking = false; };
  speechSynthesis.speak(u);
}
speechSynthesis.onvoiceschanged = () => {};

// ---------- eventi dal menu / scorciatoia ----------
window.zinny.onOpenChat(openChat);
window.zinny.onNeedKey(() => { hasKey = false; chatOpen ? showKeyForm(true) : openChat(); });
window.zinny.onVoice((on) => { voiceOn = on; voiceBtn.textContent = on ? '🔊' : '🔇'; if (!on) speechSynthesis.cancel(); });
window.zinny.onHistoryCleared(() => { log.textContent = ''; });

// ---------- avvio ----------
(async () => {
  const s = await window.zinny.state();
  hasKey = s.hasKey; voiceOn = s.voice; voiceBtn.textContent = voiceOn ? '🔊' : '🔇';
  s.history.forEach((m) => addMsg(m.role === 'user' ? 'u' : 'z', m.content));
  setPose('sit');
  sprite.addEventListener('load', () => { x = Math.min(x, maxX()); });
  lastActive = performance.now();
  x = rand(0, maxX());
  requestAnimationFrame((t) => { last = t; frame(t); });
})();
