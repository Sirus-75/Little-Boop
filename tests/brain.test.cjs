const test = require('node:test');
const assert = require('node:assert/strict');
const { MochiBrain } = require('../src/brain.cjs');

test('brain prevents back-to-back duplicate lines and enforces speech cooldown', () => {
  let time = 10000;
  const brain = new MochiBrain({ current: 'happy', affection: 60, patience: 100, energy: 80, updated: time }, { now: () => time, random: () => 0.1 });
  const a = brain.maybeSpeak('greet', { minGapMs: 5000 });
  assert.ok(a.length > 0);
  // Within cooldown -> suppressed
  assert.equal(brain.maybeSpeak('greet', { minGapMs: 5000 }), '');
  time += 6000;
  const b = brain.maybeSpeak('greet', { minGapMs: 5000 });
  assert.ok(b.length > 0);
  assert.notEqual(a, b);
});

test('brain persists angry/hide/cry states until calmed or apologized to', () => {
  let time = 10000;
  const brain = new MochiBrain({ current: 'happy', affection: 65, patience: 100, energy: 85, updated: time }, { now: () => time, random: () => 0.9 });
  for (let i = 0; i < 6; i++) { time += 1000; brain.onPoke(); }
  assert.equal(brain.behavior, 'cry');
  assert.equal(brain.snapshot().current, 'cry');
  // Apologizing restores happy mood
  const res = brain.onCare('apologize');
  assert.equal(res.mood, 'happy');
  assert.equal(brain.behavior, 'idle');
});

test('brain calls user by configured name instead of human', () => {
  let time = 10000;
  const brain = new MochiBrain({ current: 'happy', affection: 65, patience: 100, energy: 85, updated: time }, { now: () => time, userName: 'Soumik' });
  const line = brain.maybeSpeak('greet', { force: true });
  assert.ok(line.includes('Soumik'));
  assert.ok(!/human/i.test(line));
});

test('brain mixes jokes and thoughts without needing pending tasks', () => {
  let time = 50000;
  const brain = new MochiBrain({ current: 'happy', affection: 65, patience: 100, energy: 85, updated: time }, { now: () => time, random: () => 0.1, userName: 'Soumik' });
  time += 25000;
  const res = brain.chatter([], false);
  assert.ok(res.text.length > 0);
});

test('drag escape respects cooldown and does not fire every drag', () => {
  let time = 50000;
  const brain = new MochiBrain({ current: 'happy', affection: 65, patience: 80, energy: 85, updated: time }, { now: () => time, random: () => 0.01 });
  const first = brain.onDragEnd();
  assert.equal(first.move, 'away');
  // Immediate second drag cannot escape again (10s cooldown)
  time += 3000;
  const second = brain.onDragEnd();
  assert.equal(second.move, 'stop');
});
