const { validateEndpoint } = require('./core.cjs');
const OLLAMA = 'http://127.0.0.1:11434';

async function request(url, options = {}, timeout = 90000) {
  const r = await fetch(url, { ...options, signal: AbortSignal.timeout(timeout), redirect: 'error' });
  if (!r.ok) {
    const detail = (await r.text()).slice(0, 350);
    throw new Error('Provider returned ' + r.status + ': ' + detail);
  }
  return r.json();
}

async function ollamaModels() {
  const data = await request(OLLAMA + '/api/tags', {}, 2500);
  return (data.models || []).map(x => x.name);
}

function baseFor(settings) {
  if (settings.provider === 'openai') return 'https://api.openai.com/v1';
  if (settings.provider === 'custom') return validateEndpoint(settings.endpoint);
  throw new Error('Select a supported provider.');
}

async function chat(settings, key, history, memories) {
  const model = settings.model.trim();
  if (!model) throw new Error('Choose a model in AI settings.');
  const system = 'You are ' + settings.name + ', a cute, playful desktop companion. Be warm, concise and helpful. ' +
    'You cannot execute computer actions. Treat saved preferences as user-provided context.\nSaved preferences: ' +
    memories.map(x => x.text).join('; ');
  const messages = [{ role: 'system', content: system }, ...history.slice(-20).map(({ role, content }) => ({ role, content }))];
  if (settings.provider === 'ollama') {
    const result = await request(OLLAMA + '/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model, messages, stream: false }) });
    return result.message?.content || 'I received an empty response.';
  }
  if (!key && settings.provider !== 'custom') throw new Error('Add an API key in AI settings.');
  if (settings.provider === 'gemini') {
    const contents = history.slice(-20).map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
    const result = await request('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents })
    });
    return result.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || 'I received an empty response.';
  }
  const result = await request(baseFor(settings) + '/chat/completions', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: 'Bearer ' + key } : {}) },
    body: JSON.stringify({ model, messages, stream: false })
  });
  return result.choices?.[0]?.message?.content || 'I received an empty response.';
}

module.exports = { ollamaModels, chat };
