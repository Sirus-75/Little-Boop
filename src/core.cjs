const { randomUUID } = require('node:crypto');

const defaults = () => ({
  settings: { name: 'Mochi', userName: '', size: 1, top: true, quiet: false, chatter: true,
    interval: 15, startup: false, skin: 'lilac', hoodUp: true, designVersion: 3, roam: true, motionVersion: 4, wellness: false, provider: 'none', model: '', endpoint: '',
    retention: 500, position: null },
  mood: { current: 'happy', affection: 65, patience: 100, energy: 85, updated: Date.now() },
  tasks: [], reminders: [], memories: [], messages: [], shortcuts: [],
  focus: null, secrets: {}
});

function parseCommand(input, now = Date.now()) {
  const s = input.trim();
  let m;
  if (/^(i'?m\s+)?sorry\b|^forgive me\b/i.test(s)) return { type: 'care', action: 'apologize' };
  if (/^(give\s+)?(snack|treat|cookie|mochi)\b/i.test(s)) return { type: 'care', action: 'snack' };
  if (/^(pat|pet|headpat)\b/i.test(s)) return { type: 'care', action: 'pat' };
  if (/^dance\b/i.test(s)) return { type: 'care', action: 'dance' };
  if (/^(how are you|mood|status)\??$/i.test(s)) return { type: 'care', action: 'mood' };
  if ((m = /^open\s+(.+)$/i.exec(s))) return { type: 'shortcut', name: m[1].trim() };
  if ((m = /^add task\s+(.+)$/i.exec(s))) return { type: 'task', text: m[1] };
  if ((m = /^remind me in\s+(\d+)\s*(minutes?|mins?|hours?|hrs?)\s*(?:to\s+)?(.*)$/i.exec(s))) {
    const amount = Number(m[1]);
    if (amount < 1 || amount > 10080) return null;
    return { type: 'reminder', text: m[3] || 'Time for a reminder!', due: now + amount * (/^h/i.test(m[2]) ? 3600000 : 60000) };
  }
  if ((m = /^start focus\s+(\d+)$/i.exec(s))) {
    const minutes = Number(m[1]);
    if (minutes >= 1 && minutes <= 180) return { type: 'focus', minutes };
  }
  return null;
}

function makeItem(text, extra = {}) {
  return { id: randomUUID(), text: String(text).trim().slice(0, 2000), created: Date.now(), ...extra };
}

function trimHistory(state) {
  const limit = Math.max(20, Math.min(2000, Number(state.settings.retention) || 500));
  if (state.messages.length > limit) state.messages.splice(0, state.messages.length - limit);
}

function validateEndpoint(value) {
  const u = new URL(value);
  if (u.username || u.password || u.search || u.hash) throw new Error('Use a base URL without credentials or query parameters.');
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) throw new Error('Use HTTPS or a local HTTP endpoint.');
  return u.toString().replace(/\/$/, '');
}

module.exports = { defaults, parseCommand, makeItem, trimHistory, validateEndpoint };
