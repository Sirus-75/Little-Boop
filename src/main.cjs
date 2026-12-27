const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, screen, shell, dialog, Notification, safeStorage } = require('electron');
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');
const { defaults, parseCommand, makeItem, trimHistory, validateEndpoint } = require('./core.cjs');
const providers = require('./providers.cjs');

// Optional portable data directory, useful for separate profiles and testing.
if (process.env.DESKTOP_BUDDY_DATA_DIR) {
  const dataDir = path.resolve(process.env.DESKTOP_BUDDY_DATA_DIR);
  fs.mkdirSync(dataDir, { recursive:true });
  app.setPath('userData', dataDir);
}

let buddy, panel, tray, db, state, drag, quitting = false;
let walkX, walkY, walkDirection = -1, walking = false, pauseWalkingUntil = Date.now() + 2600;
let roamTarget = null, roamMode = 'wander', roamSpeed = 76, nextCursorVisit = Date.now() + 38000;
let lastCursor = null, cursorStillSince = Date.now(), dragEscapeCount = 0;
const recentSpoken = [];
function pickFreshLine(pool) {
  const fresh = pool.filter(item => {
    const key = typeof item === 'string' ? item : item.text;
    return !recentSpoken.includes(key);
  });
  const list = fresh.length ? fresh : pool;
  const pick = list[Math.floor(Math.random() * list.length)];
  recentSpoken.push(typeof pick === 'string' ? pick : pick.text);
  if (recentSpoken.length > 10) recentSpoken.shift();
  return pick;
}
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
  if (['happy', 'annoyed', 'cry', 'sulk', 'hide', 'peek', 'curious', 'surprise'].includes(mood)) {
    pauseWalkingUntil = Date.now() + Math.min(duration, 4500);
  }
  broadcast('reaction', { text, mood, duration });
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
  for (const k of ['affection', 'patience', 'energy']) state.mood[k] = Math.max(0, Math.min(100, Number(state.mood[k]) || 0));
  if (!state.mood.current) state.mood.current = 'happy';
  return state.mood;
}
function setMood(mood, { affection = 0, patience = 0, energy = 0, text = '', duration = 0, push = true } = {}) {
  const m = ensureMood();
  m.affection = Math.max(0, Math.min(100, m.affection + affection));
  m.patience = Math.max(0, Math.min(100, m.patience + patience));
  m.energy = Math.max(0, Math.min(100, m.energy + energy));
  if (mood) m.current = mood;
  m.updated = Date.now();
  // Persistent mood duration: angry/sulk/cry linger until calmed or apologized to!
  const linger = duration || (['annoyed', 'sulk', 'cry', 'hide'].includes(m.current) ? 45000 : 12000);
  if (push) {
    if (text) pauseWalkingUntil = Date.now() + 3200;
    broadcast('reaction', { text, mood: m.current, duration: linger, persistent: ['annoyed', 'sulk', 'cry', 'hide', 'sleeping'].includes(m.current) });
  }
  changed();
  return m;
}
function applyCare(action) {
  if (action === 'pat') {
    const m = setMood('happy', { affection: 12, patience: 18, text: pickFreshLine(['*purrs softly* Okay, that feels nice.', 'Hehe, more headpats please!', 'Fine… I like you again.']), duration: 6000 });
    return 'You patted ' + state.settings.name + '! Affection is now ' + m.affection + '/100.';
  }
  if (action === 'snack') {
    const m = setMood('dance', { affection: 15, patience: 20, energy: 25, text: pickFreshLine(['YUM! A snack for me?!', 'Best human ever! *happy dance*', 'Nom nom nom! Mood instantly fixed!']), duration: 5500 });
    return 'Snack delivered! ' + state.settings.name + ' is thrilled (' + m.affection + '/100 affection).';
  }
  if (action === 'apologize') {
    const m = setMood('happy', { affection: 8, patience: 35, text: pickFreshLine(['*sniffs* …okay, I forgive you.', 'Hmph. Don’t do it again, okay?', 'Apology accepted! Let’s be friends.']), duration: 6000 });
    return state.settings.name + ' forgave you! Mood is now ' + m.current + '.';
  }
  if (action === 'dance') {
    setMood('dance', { energy: -6, affection: 6, text: pickFreshLine(['Wiggle wiggle wiggle!', 'Party time on your desktop!', 'Watch these tiny paws go!']), duration: 4800 });
    return state.settings.name + ' did a happy little dance!';
  }
  if (action === 'nap') {
    setMood('sleeping', { energy: 30, text: pickFreshLine(['Zzz… five more minutes…', 'Tucking into my hoodie… goodnight!']), duration: 60000 });
    return state.settings.name + ' curled up for a nap.';
  }
  const m = ensureMood();
  return 'Mood: ' + m.current + ' · Affection ' + m.affection + '/100 · Patience ' + m.patience + '/100 · Energy ' + m.energy + '/100.';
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
    case 'drag-start': {
      if (!buddy) return;
      pauseWalkingUntil = Date.now() + 8000;
      const c = screen.getCursorScreenPoint(), b = buddy.getBounds();
      drag = { dx: c.x - b.x, dy: c.y - b.y }; return true;
    }
    case 'drag-move': {
      if (!buddy || !drag) return;
      const c = screen.getCursorScreenPoint(); buddy.setPosition(c.x - drag.dx, c.y - drag.dy); return true;
    }
    case 'drag-end': {
      if (buddy && drag) {
        const b = buddy.getBounds();
        state.settings.position = { x: b.x, y: b.y };
        walkX = undefined; walkY = undefined;
        dragEscapeCount += 1;
        if (Math.random() < (dragEscapeCount >= 2 ? 0.78 : 0.45)) {
          // Playfully refuses to stay put and dashes to a spot it prefers.
          roamTarget = pickRandomTarget();
          roamMode = 'escape';
          roamSpeed = 190;
          pauseWalkingUntil = Date.now() + 750;
          setTimeout(() => {
            const line = pickFreshLine(['Nope! I like THIS spot better!', 'Hmph! Catch me if you can!', 'You can’t tell me where to sit!', 'Not staying there, sorry not sorry.']);
            say(line, 'annoyed', 3200);
          }, 800);
        } else {
          pauseWalkingUntil = Date.now() + 1800;
        }
        save();
      }
      drag = null; return true;
    }
    case 'care': applyCare(p.action); return publicState();
    case 'mischief': {
      if (!buddy) return false;
      walkX = undefined; walkY = undefined;
      if (p.action === 'hide') {
        roamTarget = pickCornerTarget();
        roamMode = 'hide';
        roamSpeed = 210;
        pauseWalkingUntil = Date.now() + 250;
        setMood('hide', { patience: -22, affection: -8, push: false });
      } else if (p.action === 'annoyed') {
        roamTarget = pickRandomTarget();
        roamMode = 'escape';
        roamSpeed = 185;
        pauseWalkingUntil = Date.now() + 350;
        setMood('annoyed', { patience: -18, affection: -4, push: false });
      } else if (p.action === 'cry') {
        roamTarget = null;
        roamMode = 'wander';
        pauseWalkingUntil = Date.now() + 30000;
        sendBuddy('sit', true);
        setMood('cry', { patience: -30, affection: -12, energy: -10, push: false });
      }
      return true;
    }
    case 'settings': {
      const s = state.settings;
      if (typeof p.name === 'string') s.name = p.name.trim().slice(0, 32) || 'Mochi';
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
      if (t) { t.done = !t.done; if (t.done) setMood('dance', { affection: 10, patience: 12, text: 'You did it! Victory dance!', duration: 4800 }); }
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
  save(); createBuddy();
  if (state.settings.provider === 'ollama' && state.settings.model) providers.warmOllama(state.settings.model);
  tray = new Tray(trayImage()); tray.setToolTip('Mochi'); tray.on('double-click', openPanel); menu();
  ipcMain.handle('buddy:invoke', async (event, action, payload) => {
    if (![buddy?.webContents.id, panel?.webContents.id].includes(event.sender.id)) throw new Error('Unauthorized window.');
    return handle(action, payload);
  });
  if (!row) openPanel();
  let nextChatter = Date.now() + state.settings.interval * 60000;
  let nextWellness = Date.now() + 45 * 60000;
  let lastWalkTick = Date.now();
  // Autonomous 2D waypoint roaming: wanders the whole screen, visits cursor, hides, and escapes drags.
  setInterval(() => {
    const now = Date.now(), dt = Math.min(0.08, (now - lastWalkTick) / 1000);
    lastWalkTick = now;
    const active = !!(buddy && !buddy.isDestroyed() && buddy.isVisible() && !drag && now >= pauseWalkingUntil);
    if (active !== walking) {
      walking = active;
      if (!active) { walkX = undefined; walkY = undefined; }
      sendBuddy('walking', { active: walking, direction: walkDirection });
    }
    if (!active) return;

    const { b, minX, maxX, minY, maxY } = workBounds();
    if (walkX === undefined) walkX = b.x;
    if (walkY === undefined) walkY = b.y;

    // Occasionally stroll over near where the user is working/typing (privacy-safe: cursor only, no keylogging).
    if (roamMode === 'wander' && now >= nextCursorVisit && now - cursorStillSince > 4000) {
      const c = screen.getCursorScreenPoint();
      roamTarget = {
        x: Math.max(minX, Math.min(maxX, c.x + (Math.random() < 0.5 ? -b.width - 14 : 24))),
        y: Math.max(minY, Math.min(maxY, c.y - b.height * 0.55))
      };
      roamMode = 'peek';
      roamSpeed = 145;
      nextCursorVisit = now + 35000 + Math.random() * 25000;
    }

    if (!roamTarget) {
      roamTarget = pickRandomTarget();
      roamMode = 'wander';
      roamSpeed = 68 + Math.random() * 20;
    }

    const dx = roamTarget.x - walkX, dy = roamTarget.y - walkY;
    const dist = Math.hypot(dx, dy);
    if (dist <= 8) {
      const arrivedMode = roamMode;
      roamTarget = null;
      roamMode = 'wander';
      if (arrivedMode === 'hide') {
        pauseWalkingUntil = now + 7500;
        sendBuddy('reaction', { text: pickFreshLine(['Hmph… I’m hiding here.', 'Don’t look at me. Sulking.', 'Leaving me in the corner, huh?']), mood: 'hide', duration: 6800 });
      } else if (arrivedMode === 'peek') {
        pauseWalkingUntil = now + 7500;
        const line = pickFreshLine(['Ooo, what are you typing?', 'I’m watching… don’t procrastinate!', 'Wait, let me see what you’re making!', 'Ooh, looks fancy. Keep going!']);
        sendBuddy('reaction', { text: line, mood: 'peek', duration: 6500 });
      } else if (arrivedMode === 'escape') {
        pauseWalkingUntil = now + 5200;
        sendBuddy('reaction', { text: '', mood: 'sulk', duration: 4800 });
      } else {
        // Natural rest between short strolls with varied expressive faces.
        pauseWalkingUntil = now + 6000 + Math.random() * 8000;
        const idleMoods = ['sulk', 'curious', 'annoyed', 'happy', 'peek', 'surprise', 'sulk'];
        const m = idleMoods[Math.floor(Math.random() * idleMoods.length)];
        sendBuddy('reaction', { text: '', mood: m, duration: 3600 + Math.random() * 2200 });
      }
      return;
    }

    const step = Math.min(dist, roamSpeed * dt);
    const nextDir = dx < -1 ? -1 : dx > 1 ? 1 : walkDirection;
    if (nextDir !== walkDirection) {
      walkDirection = nextDir;
      sendBuddy('walking', { active: true, direction: walkDirection });
    }
    walkX = Math.max(minX, Math.min(maxX, walkX + (dx / dist) * step));
    walkY = Math.max(minY, Math.min(maxY, walkY + (dy / dist) * step));
    buddy.setPosition(Math.round(walkX), Math.round(walkY));
  }, 40);
  setInterval(() => {
    if (!buddy || buddy.isDestroyed()) return;
    const c = screen.getCursorScreenPoint(), b = buddy.getBounds();
    if (!lastCursor || Math.hypot(c.x - lastCursor.x, c.y - lastCursor.y) > 28) {
      lastCursor = { x: c.x, y: c.y };
      cursorStillSince = Date.now();
    }
    sendBuddy('cursor', { x: (c.x - b.x - b.width / 2) / 300, y: (c.y - b.y - b.height / 2) / 300 });
  }, 200);
  // Periodic reminders, focus completion, wellness nudges, and personality chatter.
  setInterval(() => {
    const now = Date.now(); let dirty = false;
    if (now >= nextWellness) {
      if (state.settings.wellness && !state.settings.quiet) notify('Hey! Drink some water and stretch for a second.');
      nextWellness = now + 45 * 60000;
    }
    for (const r of state.reminders) if (!r.fired && r.due <= now) { r.fired = true; notify(r.text); dirty = true; }
    if (state.focus && state.focus.end <= now) { state.focus = null; notify('Focus session done! Proud of you.'); dirty = true; }
    if (dirty) changed();
    if (now >= nextChatter) {
      if (!state.settings.quiet && state.settings.chatter) {
        const pending = state.tasks.filter(t => !t.done);
        const hour = new Date().getHours();
        const lines = [
          { text: 'Psst… still actually working over there?', mood: 'curious' },
          { text: 'Stop scrolling and poke me instead.', mood: 'annoyed' },
          { text: 'Just checking in. I live here now.', mood: 'happy' },
          { text: 'Whoa, don’t forget to blink!', mood: 'surprise' },
          { text: 'One tiny task at a time. You got this.', mood: 'happy' },
          { text: 'Hmph. You haven’t booped me in ages.', mood: 'annoyed' },
          { text: 'Are we being productive or just opening tabs?', mood: 'sulk' },
          { text: 'Okay, I’m bored. Say hi to me.', mood: 'sulk' },
          { text: 'Plot twist: I’m the supervisor now.', mood: 'curious' },
          { text: 'You’re doing better than you think!', mood: 'happy' },
          { text: 'Hey! Sit up straight, tiny human.', mood: 'annoyed' }
        ];
        if (hour < 12) lines.push({ text: 'Morning! Ready to actually finish something today?', mood: 'happy' });
        else if (hour >= 22 || hour < 5) lines.push({ text: 'It’s getting late… don’t blame me if I yawn.', mood: 'sulk' });
        else if (hour >= 17) lines.push({ text: 'Evening check-in: water, posture, one last win.', mood: 'curious' });
        if (state.focus) lines.push({ text: 'Shh… focus mode! Keep going, I’m guarding the screen.', mood: 'peek' });
        if (pending.length) {
          const task = pending[Math.floor(Math.random() * pending.length)];
          lines.push({ text: 'Hey! Finish "' + task.text.slice(0, 42) + '"!', mood: 'annoyed' });
          lines.push({ text: pending.length + ' task' + (pending.length > 1 ? 's' : '') + ' waiting. Just saying.', mood: 'sulk' });
        }
        const pick = pickFreshLine(lines);
        say(pick.text, pick.mood, 4200);
      }
      nextChatter = now + state.settings.interval * 60000;
    }
  }, 5000);
});
app.on('window-all-closed', () => { if (!quitting && !buddy) app.quit(); });
app.on('before-quit', () => { quitting = true; if (db) { save(); db.close(); db = null; } });
