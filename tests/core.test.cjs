const test = require('node:test');
const assert = require('node:assert/strict');
const { defaults, parseCommand, makeItem, trimHistory, validateEndpoint } = require('../src/core.cjs');

test('offline commands create predictable instructions', () => {
  assert.deepEqual(parseCommand('add task write notes'), { type:'task', text:'write notes' });
  assert.deepEqual(parseCommand('remind me in 20 minutes to stretch', 1000), { type:'reminder', text:'stretch', due:1201000 });
  assert.deepEqual(parseCommand('start focus 25'), { type:'focus', minutes:25 });
  assert.deepEqual(parseCommand('open Chrome'), { type:'shortcut', name:'Chrome' });
  assert.equal(parseCommand('start focus 999'), null);
  assert.equal(parseCommand('hello'), null);
  assert.deepEqual(parseCommand('sorry'), { type:'care', action:'apologize' });
  assert.deepEqual(parseCommand('give snack'), { type:'care', action:'snack' });
  assert.deepEqual(parseCommand('pat'), { type:'care', action:'pat' });
  assert.deepEqual(parseCommand('mood?'), { type:'care', action:'mood' });
});
test('history retention and item IDs', () => {
  const s = defaults(); s.settings.retention = 20;
  s.messages = Array.from({ length:35 }, (_,i) => i); trimHistory(s);
  assert.equal(s.messages.length, 20); assert.equal(s.messages[0], 15);
  assert.notEqual(makeItem('a').id, makeItem('a').id);
});
test('provider URLs require secure transport or loopback', () => {
  assert.equal(validateEndpoint('https://example.com/v1/'), 'https://example.com/v1');
  assert.equal(validateEndpoint('http://localhost:1234/v1'), 'http://localhost:1234/v1');
  assert.throws(() => validateEndpoint('http://example.com'));
  assert.throws(() => validateEndpoint('https://user:pass@example.com'));
});
