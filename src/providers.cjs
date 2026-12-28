const { validateEndpoint } = require('./core.cjs');
const OLLAMA = 'http://127.0.0.1:11434';
const OLLAMA_KEEP_ALIVE = '30m';

async function request(url, options = {}, timeout = 60000) {
  const r = await fetch(url, { ...options, signal: AbortSignal.timeout(timeout), redirect: 'error' });
  if (!r.ok) {
    const detail = (await r.text()).slice(0, 350);
    throw new Error('Provider returned ' + r.status + ': ' + detail);
  }
  return r;
}

async function ollamaModels() {
  const r = await request(OLLAMA + '/api/tags', {}, 2500);
  const data = await r.json();
  return (data.models || []).map(x => x.name);
}

// Preload the selected Ollama model into memory so the first chat reply starts immediately.
async function warmOllama(model) {
  if (!model || !model.trim()) return;
  try {
    await fetch(OLLAMA + '/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: model.trim(), prompt: '', stream: false, keep_alive: OLLAMA_KEEP_ALIVE }),
      signal: AbortSignal.timeout(15000),
      redirect: 'error'
    });
  } catch { /* Warmup is best-effort. */ }
}

function baseFor(settings) {
  if (settings.provider === 'openai') return 'https://api.openai.com/v1';
  if (settings.provider === 'custom') return validateEndpoint(settings.endpoint);
  throw new Error('Select a supported provider.');
}

async function readStreamLines(response, onLine) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (line) onLine(line);
    }
  }
  const rest = buffer.trim();
  if (rest) onLine(rest);
}

async function chat(settings, key, history, memories, onChunk, mood) {
  const model = settings.model.trim();
  if (!model) throw new Error('Choose a model in AI settings.');
  const moodHint = mood && mood.current
    ? ' Current mood: ' + mood.current + ' (affection ' + mood.affection + '/100, patience ' + mood.patience + '/100). Reflect your mood naturally in your tone!'
    : '';
  const who = settings.userName && settings.userName.trim() ? ' The user’s name is ' + settings.userName.trim() + ' — call them by name naturally!' : '';
  const system = 'You are ' + settings.name + ', a cute, playful desktop companion with real feelings. Be warm, funny, concise and entertaining.' + who + moodHint +
    ' You cannot execute computer actions. Treat saved preferences as user-provided context.\nSaved preferences: ' +
    memories.map(x => x.text).join('; ');
  const recent = history.slice(-12);
  const messages = [{ role: 'system', content: system }, ...recent.map(({ role, content }) => ({ role, content }))];
  const emit = text => { if (text && typeof onChunk === 'function') onChunk(text); };

  if (settings.provider === 'ollama') {
    const r = await request(OLLAMA + '/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages, stream: true, keep_alive: OLLAMA_KEEP_ALIVE, options: { num_ctx: 2048 } })
    }, 90000);
    let full = '';
    await readStreamLines(r, line => {
      try {
        const chunk = JSON.parse(line).message?.content || '';
        if (chunk) { full += chunk; emit(chunk); }
      } catch {}
    });
    return full || 'I received an empty response.';
  }

  if (!key && settings.provider !== 'custom') throw new Error('Add an API key in AI settings.');

  if (settings.provider === 'gemini') {
    const contents = recent.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
    const r = await request('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':streamGenerateContent?alt=sse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents })
    }, 90000);
    let full = '';
    await readStreamLines(r, line => {
      if (!line.startsWith('data:')) return;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') return;
      try {
        const text = JSON.parse(payload).candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
        if (text) { full += text; emit(text); }
      } catch {}
    });
    return full || 'I received an empty response.';
  }

  const r = await request(baseFor(settings) + '/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: 'Bearer ' + key } : {}) },
    body: JSON.stringify({ model, messages, stream: true })
  }, 90000);

  const contentType = (r.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('text/event-stream')) {
    const data = await r.json();
    const text = data.choices?.[0]?.message?.content || 'I received an empty response.';
    emit(text);
    return text;
  }

  let full = '';
  await readStreamLines(r, line => {
    if (!line.startsWith('data:')) return;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') return;
    try {
      const text = JSON.parse(payload).choices?.[0]?.delta?.content || '';
      if (text) { full += text; emit(text); }
    } catch {}
  });
  return full || 'I received an empty response.';
}

module.exports = { ollamaModels, warmOllama, chat };
