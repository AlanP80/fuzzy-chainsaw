const {
  app, BrowserWindow, ipcMain, screen, safeStorage, Tray, Menu,
  nativeImage, globalShortcut, shell,
} = require('electron');
const fs = require('fs');
const path = require('path');

const HISTORY_KEEP = 60; // messaggi conservati su disco
const HISTORY_SEND = 30; // messaggi inviati al modello

let win = null;
let tray = null;
let busy = false;

// ---------- file nella cartella dati dell'app ----------
const dir = () => app.getPath('userData');
const file = (n) => path.join(dir(), n);
const readJson = (n, def) => {
  try { return JSON.parse(fs.readFileSync(file(n), 'utf8')); } catch { return def; }
};
const writeJson = (n, v) => fs.writeFileSync(file(n), JSON.stringify(v, null, 2));

function config() {
  const c = readJson('config.json', {});
  return { model: 'claude-haiku-5-5', maxTokens: 400, voice: true, ...c };
}
function saveConfig(patch) { writeJson('config.json', { ...config(), ...patch }); }

function persona() {
  const p = file('persona.md');
  if (!fs.existsSync(p)) fs.copyFileSync(path.join(__dirname, 'persona.default.md'), p);
  return fs.readFileSync(p, 'utf8');
}

// ---------- chiave API (cifrata con il Portachiavi di macOS) ----------
function getKey() {
  try {
    const raw = fs.readFileSync(file('api-key.bin'));
    return safeStorage.isEncryptionAvailable()
      ? safeStorage.decryptString(raw)
      : raw.toString('utf8');
  } catch { return null; }
}
function setKey(k) {
  const data = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(k) : Buffer.from(k);
  fs.writeFileSync(file('api-key.bin'), data, { mode: 0o600 });
}
function deleteKey() { try { fs.unlinkSync(file('api-key.bin')); } catch {} }

// ---------- memoria ----------
const loadHistory = () => readJson('history.json', []);
const saveHistory = (h) => writeJson('history.json', h.slice(-HISTORY_KEEP));

// ---------- personaggi ----------
// Ogni personaggio è una cartella in assets/characters/<id>/ con character.json ({ "name": ... }),
// face.png, sprite.png (immagine di riserva) e video/<clip>.webm.
function listCharacters() {
  const base = path.join(__dirname, 'assets', 'characters');
  let dirs = [];
  try { dirs = fs.readdirSync(base, { withFileTypes: true }).filter((d) => d.isDirectory()); } catch {}
  return dirs.map((d) => {
    const dirPath = path.join(base, d.name);
    let meta = {};
    try { meta = JSON.parse(fs.readFileSync(path.join(dirPath, 'character.json'), 'utf8')); } catch {}
    let clips = [];
    try { clips = fs.readdirSync(path.join(dirPath, 'video')).filter((f) => f.endsWith('.webm')).map((f) => f.slice(0, -5)); } catch {}
    return { id: d.name, name: meta.name || d.name, clips };
  }).filter((c) => c.clips.includes('riposo')).sort((a, b) => a.name.localeCompare(b.name, 'it'));
}
let characters = [];
let currentId = null;

// selezione salvata: un id oppure 'random' (uno a caso a ogni avvio)
function resolveSelection() {
  const sel = config().character || 'zinny';
  if (sel !== 'random' && characters.some((c) => c.id === sel)) return sel;
  return characters[Math.floor(Math.random() * characters.length)]?.id || null;
}
function setCharacter(id, selection = id) {
  currentId = id;
  saveConfig({ character: selection });
  win?.webContents.send('character', id);
  buildTray();
}
function randomOther() {
  const others = characters.filter((c) => c.id !== currentId);
  return others[Math.floor(Math.random() * others.length)]?.id;
}

// ---------- finestra ----------
function placeWindow() {
  if (!win) return;
  const wa = screen.getPrimaryDisplay().workArea;
  win.setBounds(wa);
}

function createWindow() {
  win = new BrowserWindow({
    width: 800, height: 600,
    transparent: true, frame: false, hasShadow: false, resizable: false,
    skipTaskbar: true, alwaysOnTop: true, backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setIgnoreMouseEvents(true, { forward: true });
  placeWindow();
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}

function buildTray() {
  if (!tray) {
    const icon = nativeImage.createFromPath(path.join(__dirname, 'assets', 'tray.png')).resize({ width: 18, height: 18 });
    tray = new Tray(icon);
    tray.setToolTip('Zinny');
  }
  const sel = config().character || 'zinny';
  const chars = characters.map((c) => ({
    label: c.name, type: 'radio', checked: sel !== 'random' && c.id === currentId,
    click: () => setCharacter(c.id),
  }));
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Parla con ' + (characters.find((c) => c.id === currentId)?.name || 'Zinny') + '  (⌥⌘Z)', click: () => win.webContents.send('open-chat') },
    { label: 'Mostra / nascondi', click: () => (win.isVisible() ? win.hide() : win.showInactive()) },
    { type: 'separator' },
    ...(characters.length > 1 ? [{
      label: 'Personaggio',
      submenu: [
        ...chars,
        { type: 'separator' },
        { label: 'Uno a caso a ogni avvio', type: 'radio', checked: sel === 'random', click: () => setCharacter(randomOther() || currentId, 'random') },
        { label: 'Cambia personaggio ora', click: () => { const id = randomOther(); if (id) setCharacter(id, sel === 'random' ? 'random' : id); } },
      ],
    }, { type: 'separator' }] : []),
    { label: 'Dimensione', submenu: [100, 125, 150, 175, 200, 250].map((p) => ({
        label: p === 100 ? '100% (minima)' : p + '%', type: 'radio', checked: (config().size || 100) === p,
        click: () => { saveConfig({ size: p }); win.webContents.send('size', p); buildTray(); },
      })) },
    { label: 'Voce attiva', type: 'checkbox', checked: config().voice,
      click: (mi) => { saveConfig({ voice: mi.checked }); win.webContents.send('voice', mi.checked); } },
    { label: "Avvia all'accensione del Mac", type: 'checkbox', enabled: app.isPackaged,
      checked: app.getLoginItemSettings().openAtLogin,
      click: (mi) => app.setLoginItemSettings({ openAtLogin: mi.checked }) },
    { label: "Rimetti il personaggio nell'angolo", click: () => { saveConfig({ pos: null }); win.webContents.send('reset-pos'); } },
    { label: 'Modifica la personalità…', click: () => { persona(); shell.openPath(file('persona.md')); } },
    { label: 'Cambia chiave API…', click: () => { deleteKey(); win.webContents.send('need-key'); } },
    { label: 'Cancella la memoria', click: () => { saveHistory([]); win.webContents.send('history-cleared'); } },
    { type: 'separator' },
    { label: 'Esci', role: 'quit' },
  ]));
}

// ---------- chiamata a Claude (streaming) ----------
const MOOD_RULE = "Stato d'animo: inizia SEMPRE la risposta con un'etichetta tra parentesi quadre, da sola, scelta tra " +
  "[felice] (se ridi, sei contenta o scherzi), [birichina] (se fai una battuta ironica o maliziosa, o l'occhiolino), " +
  "[neutra] (tutto il resto). L'etichetta non fa parte del testo e l'utente non la vede.";

async function askClaude(text) {
  const key = getKey();
  if (!key) throw new Error('NO_KEY');
  const cfg = config();
  const history = loadHistory();
  history.push({ role: 'user', content: text });

  const now = new Date().toLocaleString('it-IT', { dateStyle: 'full', timeStyle: 'short' });
  const messages = history.slice(-HISTORY_SEND);
  while (messages.length && messages[0].role !== 'user') messages.shift();

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: cfg.model,
      max_tokens: cfg.maxTokens,
      stream: true,
      system: `${persona()}\n\n${nameRule()}\n\n${MOOD_RULE}\n\nAdesso è: ${now}.`,
      messages,
    }),
  });

  if (!res.ok) {
    let detail = '';
    try { detail = (await res.json()).error?.message || ''; } catch {}
    const err = new Error(detail || `Errore ${res.status}`);
    err.status = res.status;
    throw err;
  }

  let answer = '', mood = 'neutra', moodDone = false, pending = '';
  const decoder = new TextDecoder();
  let buf = '';
  const emit = (t) => { if (!answer) t = t.trimStart(); if (t) { answer += t; win.webContents.send('chat-delta', t); } };
  // l'etichetta [umore] iniziale viene tolta dal testo e inviata a parte
  const feed = (piece) => {
    if (moodDone) return emit(piece);
    pending += piece;
    const found = pending.match(/^\s*\[([^\]\n]{1,20})\]\s*/);
    if (found) {
      mood = found[1].trim().toLowerCase(); moodDone = true;
      win.webContents.send('chat-mood', mood);
      const rest = pending.slice(found[0].length); pending = ''; return emit(rest);
    }
    const t = pending.trimStart();
    if (t.length && (!t.startsWith('[') || pending.length > 28)) { moodDone = true; const all = pending; pending = ''; emit(all); }
  };
  for await (const chunk of res.body) {
    buf += decoder.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      try {
        const ev = JSON.parse(line.slice(5));
        if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') feed(ev.delta.text);
      } catch {}
    }
  }
  if (!moodDone && pending) emit(pending);
  history.push({ role: 'assistant', content: answer });
  saveHistory(history);
  return { text: answer, mood };
}

function nameRule() {
  const n = characters.find((c) => c.id === currentId)?.name;
  return n ? `Nome: in questo momento l'utente ti vede con l'aspetto e il nome di ${n}. Chiamati ${n}, anche se le istruzioni sopra usano un altro nome.` : '';
}

function friendlyError(e) {
  if (e.message === 'NO_KEY' || e.status === 401) return { code: 'key', text: 'Mmh, la chiave API non mi funziona. Me ne dai una nuova?' };
  if (e.status === 404) return { code: 'model', text: 'Il modello indicato in config.json non esiste: controlla il nome.' };
  if (e.status === 429) return { code: 'rate', text: 'Troppe richieste tutte insieme, dammi un attimo di respiro 😅' };
  return { code: 'net', text: `Qualcosa è andato storto (${e.message}). Sei online?` };
}

// ---------- IPC ----------
ipcMain.on('ignore-mouse', (_e, ignore) => win?.setIgnoreMouseEvents(ignore, { forward: true }));
ipcMain.on('focus', () => { app.focus({ steal: true }); win?.focus(); });
ipcMain.handle('state', () => ({ hasKey: !!getKey(), history: loadHistory().slice(-20), voice: config().voice, pos: config().pos || null, characters, character: currentId, size: config().size || 100 }));
ipcMain.handle('set-size', (_e, p) => { saveConfig({ size: Math.min(250, Math.max(100, Math.round(+p) || 100)) }); buildTray(); });
ipcMain.handle('set-pos', (_e, pos) => { saveConfig({ pos }); });
ipcMain.handle('set-key', (_e, k) => {
  k = String(k || '').trim();
  if (!k.startsWith('sk-ant-')) return { ok: false, text: 'Le chiavi Anthropic iniziano con "sk-ant-". Controlla di averla copiata tutta.' };
  setKey(k);
  return { ok: true };
});
ipcMain.handle('set-voice', (_e, on) => { saveConfig({ voice: !!on }); });
ipcMain.handle('clear-history', () => { saveHistory([]); });
ipcMain.handle('send', async (_e, text) => {
  if (busy) return { ok: false, code: 'busy', text: '' };
  busy = true;
  try { return { ok: true, ...(await askClaude(String(text))) }; }
  catch (e) { return { ok: false, ...friendlyError(e) }; }
  finally { busy = false; }
});
ipcMain.on('quit', () => app.quit());

// ---------- avvio ----------
app.whenReady().then(() => {
  if (process.platform === 'darwin') app.dock.hide();
  characters = listCharacters();
  currentId = resolveSelection();
  createWindow();
  buildTray();
  persona();
  globalShortcut.register('Alt+CommandOrControl+Z', () => win.webContents.send('open-chat'));
  screen.on('display-metrics-changed', placeWindow);
  screen.on('display-added', placeWindow);
  screen.on('display-removed', placeWindow);
});
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => app.quit());
