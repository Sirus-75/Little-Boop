const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, screen, shell, dialog, Notification, safeStorage } = require('electron');
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');
const { defaults, parseCommand, makeItem, trimHistory, validateEndpoint } = require('./core.cjs');
const { MochiBrain } = require('./brain.cjs');
const providers = require('./providers.cjs');

// Optional portable data directory, useful for separate profiles and testing.
if (process.env.DESKTOP_BUDDY_DATA_DIR) {
  const dataDir = path.resolve(process.env.DESKTOP_BUDDY_DATA_DIR);
  fs.mkdirSync(dataDir, { recursive:true });
  app.setPath('userData', dataDir);
}

let buddy, panel, tray, db, state, brain, drag, quitting = false;
let walkX, walkY, walkDirection = -1, walking = false;
let lastCursor = null, cursorActivity = false, lastCursorMoveAt = 0;
const providersList = ['none', 'ollama', 'openai', 'gemini', 'custom'];
const lock = app.requestSingleInstanceLock();
if (!lock) app.quit();
app.on('second-instance', () => { if (buddy) buddy.show(); openPanel(); });
function save() {
  trimHistory(state);
  db.prepare('INSERT OR REPLACE INTO app_state (id, value) VALUES (1, ?)').run(JSON.stringify(state));
}
function broadcast(event, data) {
  for (const w of [buddy, panel]) if (w && !w.isDestroyed()) w.webContents.send('buddy:event', { event, data });
}
function changed() { save(); broadcast('state', publicState()); }
function publicState() {
  const { secrets, ...rest } = state;
  return { ...rest, keyPresent: !!secrets[state.settings.provider] };
}
function workBounds() {
  const b = buddy.getBounds(), a = screen.getDisplayMatching(b).workArea;
  return {
    b,
    minX: a.x + 4,
    maxX: Math.max(a.x + 4, a.x + a.width - b.width - 4),
    minY: a.y + 4,
    maxY: Math.max(a.y + 4, a.y + a.height - b.height - 4)
  };
}
function pickRandomTarget() {
  const { b, minX, maxX, minY, maxY } = workBounds();
  // Prefer short, natural strolls (mostly lower half of screen) instead of nonstop edge-to-edge sprinting.
  const angle = Math.random() * Math.PI * 2;
  const dist = 110 + Math.random() * 210;
  const lowerMinY = minY + (maxY - minY) * 0.45;
  const x = Math.max(minX, Math.min(maxX, b.x + Math.cos(angle) * dist));
  const y = Math.max(lowerMinY, Math.min(maxY, b.y + Math.sin(angle) * dist * 0.55));
  return { x, y };
}
function pickCornerTarget() {
  const { minX, maxX, minY, maxY } = workBounds();
  const corners = [{ x: minX, y: maxY }, { x: maxX, y: maxY }, { x: minX, y: minY }, { x: maxX, y: minY }];
  return corners[Math.floor(Math.random() * corners.length)];
}
function sendBuddy(event, data) {
  if (buddy && !buddy.isDestroyed()) buddy.webContents.send('buddy:event', { event, data });
}
function say(text, mood = 'happy', duration = 3200) {
  if (brain && text) {
    brain.until = Math.max(brain.until, Date.now() + Math.min(duration, 4500));
    brain.target = null;
  }
  broadcast('brain', { text, mood, sitting: brain ? brain.isSitting() : false, duration });
}
function notify(text) {
  say(text, 'happy');
  if (Notification.isSupported()) new Notification({ title: state.settings.name, body: text }).show();
}
function trayImage() {
  const pixels = Buffer.alloc(32 * 32 * 4);
  const circle = (x,y,cx,cy,r) => (x-cx)**2 + (y-cy)**2 <= r*r;
  for (let y=0;y<32;y++) for (let x=0;x<32;x++) {
    let c = null;
    if (circle(x,y,7,8,6) || circle(x,y,25,8,6)) c = [184,131,88];
    if (circle(x,y,16,18,13)) c = [219,167,115];
    if (circle(x,y,11,16,2) || circle(x,y,21,16,2)) c = [57,43,48];
    if ((x-16)**2/25 + (y-22)**2/16 <= 1) c = [246,213,168];
    if (circle(x,y,16,20,2)) c = [57,43,48];
    if (c) { const i=(y*32+x)*4; pixels[i]=c[2]; pixels[i+1]=c[1]; pixels[i+2]=c[0]; pixels[i+3]=255; }
  }
  return nativeImage.createFromBitmap(pixels, { width:32, height:32 });
}
function openPanel() {
  if (!state || quitting) return;
  if (panel && !panel.isDestroyed()) { panel.show(); panel.focus(); return; }
  panel = new BrowserWindow({ width: 920, height: 720, minWidth: 680, minHeight: 500, title: 'Mochi', backgroundColor: '#f5f2fc',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  panel.loadFile(path.join(__dirname, 'panel.html'));
  panel.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  panel.webContents.on('will-navigate', e => e.preventDefault());
  panel.on('closed', () => { panel = null; });
}
function createBuddy() {
  const area = screen.getPrimaryDisplay().workArea;
  const size = Math.round(172 * state.settings.size);
  let pos = state.settings.position || { x: area.x + area.width - size - 24, y: area.y + area.height - size - 12 };
  if (!screen.getAllDisplays().some(d => pos.x >= d.bounds.x - size / 2 && pos.x < d.bounds.x + d.bounds.width && pos.y >= d.bounds.y && pos.y < d.bounds.y + d.bounds.height)) {
    pos = { x: area.x + area.width - size - 24, y: area.y + area.height - size - 12 };
  }
  buddy = new BrowserWindow({ width: size, height: size, x: pos.x, y: pos.y, transparent: true, frame: false,
    resizable: false, skipTaskbar: true, alwaysOnTop: state.settings.top, hasShadow: false,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  buddy.loadFile(path.join(__dirname, 'buddy.html'));
  buddy.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  buddy.webContents.on('will-navigate', e => e.preventDefault());
  buddy.on('closed', () => { buddy = null; });
}
function menu() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Mochi dashboard', click: openPanel },
    { label: 'Show / hide Mochi', click: () => buddy?.isVisible() ? buddy.hide() : buddy?.show() },
    { label: 'Hood up', type: 'checkbox', checked: state.settings.hoodUp, click: i => {
      state.settings.hoodUp = i.checked; broadcast('hood', i.checked); changed(); menu();
    } },
    { label: 'Quiet mode (silence popups)', type: 'checkbox', checked: state.settings.quiet, click: i => { state.settings.quiet = i.checked; changed(); menu(); } },
    { type: 'separator' }, { label: 'Quit Mochi', click: () => app.quit() }
  ]));
}
function secretFor(provider) {
  const value = state.secrets[provider];
  if (!value) return '';
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows credential protection is unavailable.');
  return safeStorage.decryptString(Buffer.from(value, 'base64'));
}
function textValue(value) {
  const text = String(value || '').trim().slice(0, 2000);
  if (!text) throw new Error('Please enter some text.');
  return text;
}
async function openShortcut(item) {
  if (item.kind === 'url') {
    const u = new URL(item.target);
    if (!['https:', 'http:'].includes(u.protocol)) throw new Error('Use a web URL.');
    await shell.openExternal(u.href);
  } else {
    const err = await shell.openPath(item.target);
    if (err) throw new Error(err);
  }
}
function ensureMood() {
  if (!state.mood || typeof state.mood !== 'object') state.mood = defaults().mood;
  if (brain) state.mood = brain.snapshot();
  return state.mood;
}
function applyBrainOutcome(res) {
  if (!res) return;
  if (res.move === 'stop') {
    brain.target = null;
    walking = false;
    sendBuddy('walking', { active: false, direction: walkDirection });
  } else if (res.move === 'corner') {
    brain.target = pickCornerTarget();
    brain.speed = 185;
  } else if (res.move === 'away') {
    brain.target = pickRandomTarget();
    brain.speed = 165;
  }
  state.mood = brain.snapshot();
  sendBuddy('brain', { mood: res.mood, sitting: res.sitting, text: res.text || '', duration: res.duration || 3400 });
  changed();
}
function applyCare(action) {
  const res = brain.onCare(action);
  applyBrainOutcome({ ...res, move: 'stop', duration: 4200 });
  return res.reply;
}
function addCommand(cmd) {
  if (cmd.type === 'care') return applyCare(cmd.action);
  if (cmd.type === 'task') { state.tasks.push(makeItem(cmd.text, { done: false })); return 'Task added!'; }
  if (cmd.type === 'reminder') { state.reminders.push(makeItem(cmd.text, { due: cmd.due, fired: false })); return 'Reminder scheduled!'; }
  if (cmd.type === 'focus') { state.focus = { end: Date.now() + cmd.minutes * 60000, minutes: cmd.minutes }; return 'Focus timer started!'; }
}
async function handle(action, p = {}) {
  switch (action) {
    case 'state': return publicState();
    case 'open': openPanel(); return true;
    case 'react': say('', p.mood === 'annoyed' ? 'annoyed' : 'happy'); return true;
    case 'poke': applyBrainOutcome(brain.onPoke()); return true;
    case 'drag-start': {
      if (!buddy) return;
      brain.target = null;
      walking = false;
      sendBuddy('walking', { active: false, direction: walkDirection });
      const c = screen.getCursorScreenPoint(), b = buddy.getBounds();
      drag = { dx: c.x - b.x, dy: c.y - b.y }; return true;
    }
    case 'drag-move': {
      if (!buddy || !drag) return;
      const c = screen.getCursorScreenPoint(); buddy.setPosition(c.x - drag.dx, c.y - drag.dy); return true;
    }
    case 'drag-cancel': drag = null; return true;
    case 'drag-end': {
      if (buddy && drag) {
        const b = buddy.getBounds();
        state.settings.position = { x: b.x, y: b.y };
        walkX = undefined; walkY = undefined;
        drag = null;
        applyBrainOutcome(brain.onDragEnd());
      } else drag = null;
      return true;
    }
    case 'care': applyCare(p.action); return publicState();
    case 'settings': {
      const s = state.settings;
      if (typeof p.name === 'string') s.name = p.name.trim().slice(0, 32) || 'Mochi';
      if (typeof p.userName === 'string') {
        s.userName = p.userName.trim().slice(0, 32);
        if (brain) brain.setUserName(s.userName);
      }
      for (const key of ['top', 'quiet', 'chatter', 'startup', 'wellness', 'hoodUp']) if (typeof p[key] === 'boolean') s[key] = p[key];
      s.roam = true;
      if (['honey','mint','lilac'].includes(p.skin)) s.skin = p.skin;
      if (p.size != null) s.size = Math.max(0.75, Math.min(1.5, Number(p.size) || 1));
      if (p.interval != null) s.interval = Math.max(5, Math.min(120, Number(p.interval) || 15));
      if (p.retention != null) s.retention = Math.max(20, Math.min(2000, Number(p.retention) || 500));
      if (providersList.includes(p.provider)) s.provider = p.provider;
      if (typeof p.model === 'string') s.model = p.model.trim().slice(0, 150);
      if (typeof p.endpoint === 'string') s.endpoint = p.endpoint ? validateEndpoint(p.endpoint) : '';
      if (typeof p.key === 'string' && p.key.trim() && s.provider !== 'none' && s.provider !== 'ollama') {
        if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows credential protection is unavailable.');
        state.secrets[s.provider] = safeStorage.encryptString(p.key.trim()).toString('base64');
      }
      if (p.clearKey) delete state.secrets[s.provider];
      if (buddy) { buddy.setAlwaysOnTop(s.top); const n = Math.round(172 * s.size); buddy.setSize(n, n); }
      broadcast('appearance', s.skin);
      broadcast('hood', s.hoodUp);
      if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: s.startup });
      changed(); menu(); return publicState();
    }
    case 'ollama': try { return { running: true, models: await providers.ollamaModels() }; } catch { return { running: false, models: [] }; }
    case 'test-provider': {
      if (state.settings.provider === 'none') throw new Error('Choose and save an AI provider first.');
      await providers.chat(state.settings, secretFor(state.settings.provider), [{ role:'user', content:'Reply with OK.' }], []);
      return true;
    }
    case 'install-ollama': await shell.openExternal('https://ollama.com/download/windows'); return true;
    case 'task-add': state.tasks.push(makeItem(textValue(p.text), { done: false })); break;
    case 'task-toggle': {
      const t = state.tasks.find(x => x.id === p.id);
      if (t) {
        t.done = !t.done;
        if (t.done) {
          brain.adjustMood('dance', { affection: 10, patience: 12 });
          applyBrainOutcome({ mood: 'dance', sitting: false, text: 'You did it! Victory dance!', move: 'stop', duration: 4200 });
        }
      }
      break;
    }
    case 'task-delete': state.tasks = state.tasks.filter(x => x.id !== p.id); break;
    case 'reminder-add': {
      const due = Number(p.due); if (!Number.isFinite(due) || due <= Date.now()) throw new Error('Choose a future time.');
      state.reminders.push(makeItem(textValue(p.text), { due, fired: false })); break;
    }
    case 'reminder-delete': state.reminders = state.reminders.filter(x => x.id !== p.id); break;
    case 'focus': {
      const minutes = Math.round(Number(p.minutes)); if (!(minutes >= 1 && minutes <= 180)) throw new Error('Choose 1–180 minutes.');
      state.focus = { end: Date.now() + minutes * 60000, minutes }; break;
    }
    case 'focus-stop': state.focus = null; break;
    case 'memory-add': state.memories.push(makeItem(textValue(p.text))); break;
    case 'memory-delete': state.memories = state.memories.filter(x => x.id !== p.id); break;
    case 'history-clear': state.messages = []; break;
    case 'shortcut-file': {
      const r = await dialog.showOpenDialog(panel, { properties: ['openFile', 'openDirectory'], title: 'Choose an app or folder to open' });
      if (!r.canceled) state.shortcuts.push(makeItem(path.basename(r.filePaths[0]), { target: r.filePaths[0], kind: 'path' })); break;
    }
    case 'shortcut-url': {
      const u = new URL(p.url); if (!['https:', 'http:'].includes(u.protocol)) throw new Error('Use a web URL.');
      state.shortcuts.push(makeItem(textValue(p.text || u.hostname), { target: u.href, kind: 'url' })); break;
    }
    case 'shortcut-open': {
      const item = state.shortcuts.find(x => x.id === p.id); if (!item) throw new Error('Shortcut not found.');
      await openShortcut(item); return true;
    }
    case 'shortcut-delete': state.shortcuts = state.shortcuts.filter(x => x.id !== p.id); break;
    case 'chat': {
      const content = textValue(p.text), cmd = parseCommand(content);
      state.messages.push({ role: 'user', content, time: Date.now() });
      let answer;
      if (cmd?.type === 'shortcut') {
        const entry = state.shortcuts.find(x => x.text.toLowerCase() === cmd.name.toLowerCase());
        if (entry) {
          await openShortcut(entry);
          answer = 'Opening ' + entry.text + '!';
        } else answer = 'I couldn’t find that shortcut. Add it in the Shortcuts section first.';
      }
      else if (cmd) answer = addCommand(cmd);
      else if (state.settings.provider === 'none') answer = 'I’m in offline mode! Try “add task …”, “remind me in 20 minutes to …”, or “start focus 25”. Enable AI in Settings to chat freely.';
      else {
        broadcast('chat-stream-start', {});
        try {
          answer = await providers.chat(
            state.settings,
            secretFor(state.settings.provider),
            state.messages,
            state.memories,
            chunk => broadcast('chat-stream', { chunk }),
            ensureMood()
          );
        }
        catch (e) {
          broadcast('chat-stream-end', {});
          state.messages.pop(); save();
          throw new Error('AI connection failed. ' + e.message);
        }
        broadcast('chat-stream-end', {});
      }
      state.messages.push({ role: 'assistant', content: answer, time: Date.now() }); changed(); return publicState();
    }
    default: throw new Error('Unknown action.');
  }
  changed(); return publicState();
}
app.whenReady().then(async () => {
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  db = new DatabaseSync(path.join(app.getPath('userData'), 'buddy.db'));
  db.exec('CREATE TABLE IF NOT EXISTS app_state (id INTEGER PRIMARY KEY, value TEXT NOT NULL)');
  const row = db.prepare('SELECT value FROM app_state WHERE id = 1').get();
  const initial = defaults();
  if (row) {
    const stored = JSON.parse(row.value);
    state = { ...initial, ...stored, settings: { ...initial.settings, ...stored.settings } };
  } else {
    state = initial;
    try {
      const models = await providers.ollamaModels();
      if (models.length) { state.settings.provider = 'ollama'; state.settings.model = models[0]; }
    } catch {}
  }
  const previousSettings = row ? JSON.parse(row.value).settings || {} : {};
  state.settings.roam = true;
  state.settings.motionVersion = 4;
  if (state.settings.designVersion !== 3 || (row && !previousSettings.designVersion)) {
    state.settings.skin = 'lilac'; state.settings.hoodUp = true; state.settings.designVersion = 3;
  }
  brain = new MochiBrain(ensureMood(), { userName: state.settings.userName || '' });
  save(); createBuddy();
  if (state.settings.provider === 'ollama' && state.settings.model) providers.warmOllama(state.settings.model);
  tray = new Tray(trayImage()); tray.setToolTip('Mochi'); tray.on('double-click', openPanel); menu();
  ipcMain.handle('buddy:invoke', async (event, action, payload) => {
    if (![buddy?.webContents.id, panel?.webContents.id].includes(event.sender.id)) throw new Error('Unauthorized window.');
    return handle(action, payload);
  });
  if (!row) openPanel();
  let nextChatter = Date.now() + 20000;
  let nextWellness = Date.now() + 45 * 60000;
  let lastWalkTick = Date.now();
  // Single brain loop: calm roaming, workspace peeking, persistent moods, zero overlapping messages.
  setInterval(() => {
    const now = Date.now(), dt = Math.min(0.08, (now - lastWalkTick) / 1000);
    lastWalkTick = now;
    if (!buddy || buddy.isDestroyed() || !buddy.isVisible() || drag) return;

    const decision = brain.tick(cursorActivity);
    if (decision) {
      if (decision.action === 'peek') {
        const { b, minX, maxX, minY, maxY } = workBounds();
        const c = screen.getCursorScreenPoint();
        brain.target = {
          x: Math.max(minX, Math.min(maxX, c.x + (c.x > (minX + maxX) / 2 ? -b.width - 12 : 20))),
          y: Math.max(minY, Math.min(maxY, c.y - b.height * 0.5))
        };
        brain.speed = 115;
      } else if (decision.action === 'stroll') {
        brain.target = pickRandomTarget();
        brain.speed = 92 + Math.random() * 28;
      } else if (decision.action === 'dance') {
        brain.target = null;
        if (walking) { walking = false; sendBuddy('walking', { active: false, direction: walkDirection }); }
        const text = brain.maybeSpeak('dance', { minGapMs: 12000 });
        sendBuddy('brain', { mood: 'dance', sitting: false, text, duration: 3600 });
      } else if (decision.action === 'nap') {
        brain.target = null;
        if (walking) { walking = false; sendBuddy('walking', { active: false, direction: walkDirection }); }
        const text = brain.maybeSpeak('nap', { minGapMs: 16000 });
        sendBuddy('brain', { mood: 'sleeping', sitting: true, text, duration: 4800 });
      } else if (decision.action === 'rest') {
        brain.target = null;
        if (walking) { walking = false; sendBuddy('walking', { active: false, direction: walkDirection }); }
        const cat = decision.mood === 'annoyed' ? 'chatterGrumpy' : (Math.random() < 0.5 ? 'thought' : 'joke');
        const text = Math.random() < 0.4 ? brain.maybeSpeak(cat, { minGapMs: 14000 }) : '';
        sendBuddy('brain', { mood: decision.mood, sitting: brain.isSitting(), text, duration: 3600 });
      }
      state.mood = brain.snapshot();
    }

    if (!brain.target) {
      if (walking) { walking = false; sendBuddy('walking', { active: false, direction: walkDirection }); }
      return;
    }

    const { b, minX, maxX, minY, maxY } = workBounds();
    if (walkX === undefined) walkX = b.x;
    if (walkY === undefined) walkY = b.y;
    const dx = brain.target.x - walkX, dy = brain.target.y - walkY;
    const dist = Math.hypot(dx, dy);

    if (dist <= 8) {
      brain.target = null;
      walking = false;
      sendBuddy('walking', { active: false, direction: walkDirection });
      if (brain.behavior === 'peek') {
        const line = brain.maybeSpeak('peek', { minGapMs: 14000 });
        sendBuddy('brain', { mood: 'peek', sitting: true, text: line, duration: 4200 });
      } else if (brain.behavior === 'hide') {
        sendBuddy('brain', { mood: 'hide', sitting: true });
      } else {
        sendBuddy('brain', { mood: brain.snapshot().current, sitting: brain.isSitting() });
      }
      walkX = undefined; walkY = undefined;
      return;
    }

    const nextDir = dx < -1 ? -1 : dx > 1 ? 1 : walkDirection;
    if (!walking || nextDir !== walkDirection) {
      walking = true;
      walkDirection = nextDir;
      sendBuddy('walking', { active: true, direction: walkDirection });
    }
    const step = Math.min(dist, brain.speed * dt);
    walkX = Math.max(minX, Math.min(maxX, walkX + (dx / dist) * step));
    walkY = Math.max(minY, Math.min(maxY, walkY + (dy / dist) * step));
    buddy.setPosition(Math.round(walkX), Math.round(walkY));
  }, 40);

  setInterval(() => {
    if (!buddy || buddy.isDestroyed()) return;
    const c = screen.getCursorScreenPoint(), b = buddy.getBounds();
    const now = Date.now();
    if (!lastCursor || Math.hypot(c.x - lastCursor.x, c.y - lastCursor.y) > 22) {
      lastCursor = { x: c.x, y: c.y };
      lastCursorMoveAt = now;
    }
    cursorActivity = now - lastCursorMoveAt < 10000;
    sendBuddy('cursor', { x: (c.x - b.x - b.width / 2) / 300, y: (c.y - b.y - b.height / 2) / 300 });
  }, 200);

  // Periodic reminders, focus completion, wellness nudges, and cooldown-protected chatter.
  setInterval(() => {
    const now = Date.now(); let dirty = false;
    if (now >= nextWellness) {
      if (state.settings.wellness && !state.settings.quiet) notify('Drink some water and stretch for a second.');
      nextWellness = now + 45 * 60000;
    }
    for (const r of state.reminders) if (!r.fired && r.due <= now) { r.fired = true; notify(r.text); dirty = true; }
    if (state.focus && state.focus.end <= now) { state.focus = null; notify('Focus session done! Proud of you.'); dirty = true; }
    if (dirty) changed();
    if (now >= nextChatter) {
      if (!state.settings.quiet && state.settings.chatter) {
        const res = brain.chatter(state.tasks.filter(t => !t.done), !!state.focus);
        if (res.text) sendBuddy('brain', { mood: res.mood, sitting: brain.isSitting(), text: res.text, duration: 4000 });
      }
      nextChatter = now + 22000 + Math.random() * 14000;
    }
  }, 5000);
});
app.on('window-all-closed', () => { if (!quitting && !buddy) app.quit(); });
app.on('before-quit', () => { quitting = true; if (db) { save(); db.close(); db = null; } });
