const api = (action, payload = {}) => window.buddy.call(action, payload);
const main = document.querySelector('#main');
let state, page = 'home', ollama = { running:false, models:[] }, toastTimer, busy = false;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date = n => new Date(n).toLocaleString();
const $ = s => document.querySelector(s);
function toast(message) {
  const el = $('#toast'); el.textContent = message; el.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 4500);
}
async function run(action, payload = {}, redraw = true) {
  try {
    const result = await api(action, payload);
    if (result && result.settings) { state = result; if (redraw) render(); }
    return result;
  } catch (e) { toast(e.message.replace(/^Error invoking remote method '[^']+': Error: /, '')); return null; }
}
const providerName = () => ({ none:'Offline mode', ollama:'Ollama', openai:'OpenAI', gemini:'Gemini', custom:'Custom provider' }[state.settings.provider]);
function header(title, sub) { return '<h1>' + title + '</h1><p class="subtitle">' + sub + '</p>'; }
function list(items, template, empty) { return '<div class="list">' + (items.length ? items.map(template).join('') : '<p class="muted">' + empty + '</p>') + '</div>'; }
function item(text, buttons, cls = '') { return '<div class="item"><span class="text ' + cls + '">' + text + '</span>' + buttons + '</div>'; }
function del(action, id) { return '<button class="small danger" data-action="' + action + '" data-id="' + esc(id) + '">Delete</button>'; }
function render() {
  if (!state) return;
  document.querySelectorAll('[data-page]').forEach(b => b.classList.toggle('active', b.dataset.page === page));
  if (page === 'home') {
    const pending = state.tasks.filter(t => !t.done).length;
    const mood = state.mood || { current: 'happy', affection: 65, patience: 100, energy: 85 };
    const moodLabels = { happy: 'Happy', dance: 'Excited', annoyed: 'Annoyed', sulk: 'Sulking', cry: 'Crying', hide: 'Hiding', peek: 'Curious', curious: 'Curious', surprise: 'Surprised', sleeping: 'Sleepy' };
    const greetName = state.settings.userName ? ', ' + esc(state.settings.userName) : '';
    main.innerHTML = header('Hey' + greetName + '! I’m ' + esc(state.settings.name) + '!', 'Your little desktop buddy — hanging out, cracking jokes, and keeping you company.') +
      '<section class="card hero"><div><span class="pill">Mood: ' + esc(moodLabels[mood.current] || mood.current) + '</span><h2>Tiny companion, big attitude.</h2><p>Poke me to react, double-click to open this studio, or try dragging me (no promises I’ll stay put).</p><button class="primary" data-go="chat">Talk to ' + esc(state.settings.name) + '</button></div><div class="hero-art" aria-hidden="true">🧸</div></section>' +
      '<section class="card"><h2>Mood & Care</h2><div class="meters">' +
      '<div><span>Affection</span><div class="bar"><div class="fill" style="width:' + Math.max(0, Math.min(100, mood.affection)) + '%"></div></div><small>' + mood.affection + '/100</small></div>' +
      '<div><span>Patience</span><div class="bar"><div class="fill warn" style="width:' + Math.max(0, Math.min(100, mood.patience)) + '%"></div></div><small>' + mood.patience + '/100</small></div>' +
      '<div><span>Energy</span><div class="bar"><div class="fill energy" style="width:' + Math.max(0, Math.min(100, mood.energy)) + '%"></div></div><small>' + mood.energy + '/100</small></div>' +
      '</div><div class="row" style="margin-top:12px">' +
      '<button data-care="pat">Pat head</button><button data-care="snack">Give snack</button><button data-care="apologize">Apologize</button><button data-care="dance">Dance</button><button data-care="nap">Nap</button></div></section>' +
      '<div class="grid"><section class="card"><div class="stat">' + pending + '</div><div>Tasks waiting</div><button data-go="tasks">View tasks</button></section>' +
      '<section class="card"><div class="stat">' + state.reminders.filter(r => !r.fired).length + '</div><div>Upcoming reminders</div><button data-go="tasks">View reminders</button></section>' +
      '<section class="card"><div class="stat">◷</div><div>Focus session</div><button data-go="focus">Open timer</button></section></div>' +
      '<section class="card"><h2>AI Brain</h2><p><span class="dot"></span> ' + esc(providerName()) + '</p><p class="muted">Ollama ' + (ollama.running ? 'is running locally (kept warm for fast replies).' : 'was not detected on the default port.') + '</p><button data-go="settings">Configure AI</button></section>';
  } else if (page === 'chat') {
    main.innerHTML = header('Chat with ' + esc(state.settings.name), esc(providerName()) + ' · Local conversation history') +
      '<section class="card"><div class="chat-log" id="chat-log">' +
      (state.messages.length ? state.messages.map(m => '<div class="message ' + (m.role === 'user' ? 'user' : 'assistant') + '">' + esc(m.content) + '</div>').join('') : '<p class="muted">Say hello! You can also type “add task finish report”.</p>') +
      '</div><form id="chat-form" class="row"><input id="chat-input" maxlength="2000" placeholder="Message your buddy…" required autocomplete="off"><button class="primary" ' + (busy ? 'disabled' : '') + '>Send</button></form>' +
      '<div class="hint">Offline commands · add task … · remind me in 20 minutes to … · start focus 25 · sorry · give snack · pat · dance · mood</div></section>';
    const log = $('#chat-log'); log.scrollTop = log.scrollHeight;
  } else if (page === 'tasks') {
    main.innerHTML = header('Tasks & reminders', 'Keep track of the little things.') +
      '<section class="card"><h2>Tasks</h2><form id="task-form" class="row"><input id="task-text" placeholder="New task" required maxlength="2000"><button class="primary">Add task</button></form>' +
      list(state.tasks, t => '<div class="item"><input type="checkbox" aria-label="Complete task" data-toggle="' + esc(t.id) + '" ' + (t.done ? 'checked' : '') + '><span class="text ' + (t.done ? 'done' : '') + '">' + esc(t.text) + '</span>' + del('task-delete', t.id) + '</div>', 'No tasks yet.') + '</section>' +
      '<section class="card"><h2>Reminders</h2><form id="reminder-form"><label for="rem-text">What should I remind you about?</label><input id="rem-text" required maxlength="2000"><label for="rem-date">When</label><div class="row"><input type="datetime-local" id="rem-date" required><button class="primary">Schedule</button></div></form>' +
      list(state.reminders, r => item(esc(r.text) + '<br><small>' + esc(date(r.due)) + (r.fired ? ' · Delivered' : '') + '</small>', del('reminder-delete', r.id)), 'No reminders scheduled.') + '</section>';
  } else if (page === 'focus') {
    main.innerHTML = header('Focus time', 'A calm timer for your next work session.') +
      '<section class="card"><div id="timer" class="timer">25:00</div><p class="muted">' + (state.focus ? 'Session in progress' : 'Ready when you are') + '</p>' +
      '<form id="focus-form" class="row"><input id="minutes" type="number" min="1" max="180" value="25" required><button class="primary">Start focus</button><button type="button" data-action="focus-stop">Stop</button></form></section>';
    updateTimer();
  } else if (page === 'shortcuts') {
    main.innerHTML = header('Shortcuts', 'Open the apps, folders and websites you choose.') +
      '<section class="card"><button class="primary" data-action="shortcut-file">Choose app or folder</button>' +
      '<form id="url-form"><label for="url-name">Website name</label><input id="url-name" required><label for="url-value">Web address</label><div class="row"><input id="url-value" type="url" placeholder="https://example.com" required><button>Add website</button></div></form>' +
      list(state.shortcuts, s => item(esc(s.text), '<button class="small" data-action="shortcut-open" data-id="' + esc(s.id) + '">Open</button>' + del('shortcut-delete', s.id)), 'No shortcuts yet.') + '</section>';
  } else if (page === 'settings') {
    const s = state.settings;
    main.innerHTML = header('Settings', 'Customize ' + esc(s.name) + '’s look, vibe, and AI brain.') +
      '<form id="settings-form"><section class="card"><h2>' + esc(s.name) + '</h2><label for="name">Companion name</label><input id="name" maxlength="32" value="' + esc(s.name) + '">' +
      '<label for="userName">Your name (so ' + esc(s.name) + ' calls you by name)</label><input id="userName" maxlength="32" placeholder="Enter your name" value="' + esc(s.userName || '') + '">' +
      '<label for="size">Size</label><select id="size">' + [0.75,1,1.25,1.5].map(n => '<option value="' + n + '" ' + (s.size === n ? 'selected' : '') + '>' + Math.round(n*100) + '%</option>').join('') + '</select>' +
      '<label for="skin">Hoodie color</label><select id="skin">' + [['lilac','Lavender (classic)'],['mint','Mint'],['honey','Honey']].map(([v,lbl]) => '<option ' + (s.skin === v ? 'selected' : '') + ' value="' + v + '">' + lbl + '</option>').join('') + '</select>' +
      ['hoodUp','top','quiet','chatter','startup','wellness'].map((k,i) => '<label class="check"><input type="checkbox" id="' + k + '" ' + (s[k] ? 'checked' : '') + '> ' + ['Hood up','Always on top','Quiet mode (silence popups)','Playful interruptions & comments','Start with Windows','Water and stretch reminders'][i] + '</label>').join('') +
      '<label class="check"><input type="checkbox" id="roam" checked disabled> Roam around the screen & peek (always on)</label>' +
      '<label for="interval">Interruption interval (minutes)</label><input id="interval" type="number" min="5" max="120" value="' + s.interval + '"></section>' +
      '<section class="card"><h2>AI Brain</h2><p class="muted">Ollama ' + (ollama.running ? 'is running (streaming + keep_alive enabled)' : 'was not detected') + '. Cloud providers also stream replies live.</p>' +
      '<div class="row"><button type="button" data-action="refresh-ollama">Detect Ollama</button><button type="button" data-action="install-ollama">Install Ollama ↗</button></div>' +
      '<label for="provider">Provider</label><select id="provider">' + [['none','No AI'],['ollama','Ollama'],['openai','OpenAI'],['gemini','Google Gemini'],['custom','OpenAI-compatible endpoint']].map(([v,n]) => '<option value="' + v + '" ' + (s.provider === v ? 'selected' : '') + '>' + n + '</option>').join('') + '</select>' +
      '<div id="provider-fields"></div></section>' +
      '<section class="card"><h2>History</h2><label for="retention">Maximum messages stored</label><input id="retention" type="number" min="20" max="2000" value="' + s.retention + '"></section>' +
      '<button class="primary">Save settings</button></form>';
    renderProviderFields(s.model, s.endpoint);
    $('#provider').onchange = () => renderProviderFields('', '');
  } else if (page === 'data') {
    main.innerHTML = header('Memory & data', 'Choose what your buddy remembers.') +
      '<section class="card"><h2>Saved preferences</h2><p class="muted">These notes are included in AI requests when you chat. Cloud providers receive them with your conversation.</p>' +
      '<form id="memory-form" class="row"><input id="memory-text" placeholder="I prefer short answers" required maxlength="2000"><button class="primary">Save memory</button></form>' +
      list(state.memories, m => item(esc(m.text), del('memory-delete', m.id)), 'No saved memories.') + '</section>' +
      '<section class="card"><h2>Conversation history</h2><p>' + state.messages.length + ' messages stored on this PC.</p><button class="danger" data-action="history-clear">Clear history</button></section>' +
      '<section class="card"><h2>Local storage</h2><p class="muted">Data is kept in the app’s local SQLite database. API keys are protected by Windows credential encryption.</p></section>';
  }
}
function renderProviderFields(model, endpoint) {
  const p = $('#provider').value, target = $('#provider-fields');
  if (p === 'none') { target.innerHTML = '<p class="hint">All built-in features remain available.</p>'; return; }
  const defaults = { openai:'gpt-4o-mini', gemini:'gemini-2.5-flash' };
  target.innerHTML = (p === 'custom' ? '<label for="endpoint">Base URL (include /v1 if required)</label><input id="endpoint" type="url" placeholder="https://provider.example/v1" value="' + esc(endpoint) + '">' : '') +
    '<label for="model">Model name</label><input id="model" list="models" value="' + esc(model || defaults[p] || '') + '" placeholder="Enter model name"><datalist id="models">' +
    (p === 'ollama' ? ollama.models.map(m => '<option value="' + esc(m) + '"></option>').join('') : '') + '</datalist>' +
    (p !== 'ollama' ? '<label for="key">API key</label><input id="key" type="password" autocomplete="new-password" placeholder="' + (p === state.settings.provider && state.keyPresent ? 'Key saved; leave blank to keep' : 'Enter key (optional for custom)') + '"><label class="check"><input id="clear-key" type="checkbox"> Remove saved key</label>' : '') +
    '<p class="hint">Save settings before testing the connection.</p><button type="button" data-action="test-provider">Test saved connection</button>';
}
function updateTimer() {
  const el = $('#timer'); if (!el) return;
  const seconds = state.focus ? Math.max(0, Math.ceil((state.focus.end-Date.now())/1000)) : 1500;
  el.textContent = String(Math.floor(seconds/60)).padStart(2,'0') + ':' + String(seconds%60).padStart(2,'0');
}
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.page || b.dataset.go) { page = b.dataset.page || b.dataset.go; render(); return; }
  if (b.dataset.care) { await run('care', { action: b.dataset.care }); return; }
  const a = b.dataset.action; if (!a) return;
  if (a === 'refresh-ollama') { ollama = await run('ollama', {}, false) || ollama; toast(ollama.running ? 'Ollama detected.' : 'Ollama is not running on port 11434.'); render(); return; }
  if (a === 'test-provider') { b.disabled = true; const r = await run('test-provider', {}, false); if (r) toast('Connection successful.'); b.disabled = false; return; }
  if (a === 'history-clear' && !confirm('Delete all conversation history?')) return;
  await run(a, { id:b.dataset.id });
});
document.addEventListener('change', e => { if (e.target.dataset.toggle) run('task-toggle', { id:e.target.dataset.toggle }); });
document.addEventListener('submit', async e => {
  e.preventDefault(); const id = e.target.id;
  if (id === 'task-form') await run('task-add', { text:$('#task-text').value });
  if (id === 'reminder-form') await run('reminder-add', { text:$('#rem-text').value, due:new Date($('#rem-date').value).getTime() });
  if (id === 'focus-form') await run('focus', { minutes:$('#minutes').value });
  if (id === 'memory-form') await run('memory-add', { text:$('#memory-text').value });
  if (id === 'url-form') await run('shortcut-url', { text:$('#url-name').value, url:$('#url-value').value });
  if (id === 'settings-form') {
    const p = { name:$('#name').value, userName:$('#userName').value, skin:$('#skin').value, size:$('#size').value, interval:$('#interval').value, retention:$('#retention').value,
      provider:$('#provider').value, model:$('#model')?.value || '', endpoint:$('#endpoint')?.value || '', key:$('#key')?.value || '', clearKey:!!$('#clear-key')?.checked };
    for (const k of ['hoodUp','top','quiet','chatter','startup','roam','wellness']) p[k] = $('#' + k).checked;
    if (await run('settings', p)) toast('Settings saved.');
  }
  if (id === 'chat-form' && !busy) {
    const text = $('#chat-input').value; if (!text.trim()) return;
    busy = true; $('#chat-input').value = ''; $('#chat-form button').disabled = true;
    const log = $('#chat-log');
    if (log) {
      log.querySelector('.muted')?.remove();
      const userEl = document.createElement('div');
      userEl.className = 'message user';
      userEl.textContent = text;
      log.appendChild(userEl);
      const botEl = document.createElement('div');
      botEl.className = 'message assistant';
      botEl.id = 'stream-bubble';
      botEl.textContent = '…';
      log.appendChild(botEl);
      log.scrollTop = log.scrollHeight;
    }
    await run('chat', { text });
    busy = false;
    if (page === 'chat') { render(); $('#chat-input')?.focus(); }
  }
});
window.buddy.on(({event,data}) => {
  if (event === 'state') { state = data; if (!['settings','chat','tasks','data','shortcuts'].includes(page)) render(); }
  if (event === 'chat-stream' && page === 'chat') {
    const el = $('#stream-bubble');
    if (el) {
      if (el.textContent === '…') el.textContent = '';
      el.textContent += data.chunk || '';
      const log = $('#chat-log'); if (log) log.scrollTop = log.scrollHeight;
    }
  }
});
setInterval(updateTimer, 1000);
(async () => { state = await run('state', {}, false); ollama = await run('ollama', {}, false) || ollama; render(); })();
