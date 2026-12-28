// Centralized companion brain for Mochi.
// Owns personality, moods, user name personalization, spontaneous entertainment
// (jokes, thoughts, dances, naps, peeking), movement rhythm, and anti-repeat memory.

const PHRASES = {
  greet: ['Oh, hi {name}!', 'Boop! Hey {name}!', 'Hehe, hey there {name}!', 'Need a laugh, {name}?', 'Hi {name}!'],
  curious: ['Hm? What’s up, {name}?', 'Whatcha making, {name}?', 'Just poking me for fun, {name}?', 'Ooh, tell me what we’re doing!'],
  annoyed: ['Hey {name}, personal space!', 'Stop poking me, {name}!', 'Careful… I’m losing patience!', 'Seriously, {name}? Again?', 'Hmph! Back off!'],
  hide: ['Hmph. I’m hiding in the corner.', 'Don’t talk to me right now, {name}.', 'Going somewhere quiet.'],
  cry: ['*sniffs* That was mean, {name}…', 'I’m gonna sit here and cry…', 'Okay… my feelings are hurt.'],
  forgive: ['*sniffs* …okay {name}, I forgive you.', 'Hmph. You’re lucky I’m cute, {name}.', 'Fine… we’re good again!'],
  drag: ['Whoa, careful {name}!', 'Hands off the hoodie!', 'Easy! Not a folder, {name}!', 'Wheee! New spot!'],
  escape: ['Nope, I prefer this spot.', 'Hmph. Moving myself back.', 'I’ll sit where I want, thanks.', 'Catch me if you can, {name}!'],
  peek: ['Watcha working on, {name}?', 'Ooh, looks cool {name}!', 'Just keeping you company right here.', 'Don’t mind me, just vibing beside you.', 'Show me what you’re making!'],
  pat: ['*purrs softly* Thanks, {name}.', 'Hehe, okay… I like that.', 'More headpats later, deal {name}?'],
  snack: ['YUM! Best snack ever, {name}!', 'Nom nom! Instantly forgiven!', 'Snacks make everything better!'],
  dance: ['Wiggle wiggle!', 'Tiny paw party!', 'Look at these moves, {name}!', 'Vibing time!'],
  nap: ['Zzz… five more minutes…', 'Hoodie nap mode…', 'Wake me up if something cool happens…'],
  joke: [
    'Why do programmers hate nature? Too many bugs.',
    'I tried to catch fog yesterday… I mist.',
    'Why did the computer catch cold? It left its Windows open!',
    'My favorite exercise is running… out of battery.',
    'Do you ever look at a folder and think… nah, later?',
    'Knock knock. Who’s there? Mochi. Always Mochi.'
  ],
  thought: [
    'Fun fact: I live rent-free on your screen, {name}.',
    'Honestly, this wallpaper is pretty cozy.',
    'If I had tiny headphones with music, I’d be vibing right now.',
    'Plot twist: I’m the main character on this desktop.',
    'Hey {name}, you’re doing awesome today.',
    'Just hanging out while you do cool stuff.'
  ],
  chatterHappy: [
    'One chill minute at a time, {name}.',
    'You’re doing great today, {name}!',
    'Boop me if you get bored!',
    'Water break soon, {name}?',
    'Don’t forget to blink!',
    'I’m right here if you need company.'
  ],
  chatterGrumpy: [
    'Hmph. Still slightly mad, {name}.',
    'Maybe a snack would help… just saying.',
    'Sit up straight, {name}.',
    'You haven’t apologized yet, you know.'
  ]
};

function clamp(n, min = 0, max = 100) {
  return Math.max(min, Math.min(max, Math.round(Number(n) || 0)));
}

class MochiBrain {
  constructor(moodState, { now = () => Date.now(), random = Math.random, userName = '' } = {}) {
    this.now = now;
    this.random = random;
    this.userName = (userName || '').trim();
    this.moodState = moodState || { current: 'happy', affection: 65, patience: 100, energy: 85, updated: now() };
    this.behavior = 'idle'; // idle | stroll | sit | peek | escape | hide | cry | sleep | dance
    this.target = null;
    this.speed = 92;
    this.until = now() + 2000;
    this.lastSpeechAt = 0;
    this.lastEscapeAt = 0;
    this.lastPeekAt = 0;
    this.lastAmbientAt = now() + 4000;
    this.lastPokeAt = 0;
    this.pokeCount = 0;
    this.recentLines = [];
  }

  setUserName(name) {
    this.userName = String(name || '').trim().slice(0, 32);
  }

  format(line) {
    const name = this.userName || 'friend';
    return String(line).replaceAll('{name}', name);
  }

  snapshot() {
    return {
      current: this.moodState.current,
      affection: clamp(this.moodState.affection),
      patience: clamp(this.moodState.patience),
      energy: clamp(this.moodState.energy),
      updated: this.moodState.updated
    };
  }

  pickLine(category) {
    const pool = PHRASES[category] || PHRASES.greet;
    const fresh = pool.filter(line => !this.recentLines.includes(line));
    const list = fresh.length ? fresh : pool;
    const raw = list[Math.floor(this.random() * list.length)];
    this.recentLines.push(raw);
    if (this.recentLines.length > 18) this.recentLines.shift();
    return this.format(raw);
  }

  maybeSpeak(category, { minGapMs = 4000, force = false } = {}) {
    const t = this.now();
    if (!force && t - this.lastSpeechAt < minGapMs) return '';
    this.lastSpeechAt = t;
    return this.pickLine(category);
  }

  adjustMood(current, { affection = 0, patience = 0, energy = 0 } = {}) {
    if (current) this.moodState.current = current;
    this.moodState.affection = clamp(this.moodState.affection + affection);
    this.moodState.patience = clamp(this.moodState.patience + patience);
    this.moodState.energy = clamp(this.moodState.energy + energy);
    this.moodState.updated = this.now();
    return this.snapshot();
  }

  onPoke() {
    const t = this.now();
    if (t - this.lastPokeAt > 7000) this.pokeCount = 0;
    this.lastPokeAt = t;
    this.pokeCount += 1;

    if (this.behavior === 'cry' || this.moodState.current === 'cry') {
      this.pokeCount = 0;
      this.behavior = 'idle';
      this.target = null;
      this.until = t + 3500;
      this.adjustMood('happy', { affection: 8, patience: 25 });
      return { mood: 'happy', sitting: false, text: this.maybeSpeak('forgive', { force: true }), duration: 3800, move: null };
    }

    if (this.pokeCount >= 6 || this.moodState.patience <= 15) {
      this.pokeCount = 0;
      this.behavior = 'cry';
      this.target = null;
      this.until = t + 28000;
      this.adjustMood('cry', { affection: -10, patience: -25, energy: -8 });
      return { mood: 'cry', sitting: true, text: this.maybeSpeak('cry', { force: true }), duration: 4800, move: 'stop' };
    }

    if (this.pokeCount === 5 || this.moodState.patience <= 30) {
      this.behavior = 'hide';
      this.until = t + 22000;
      this.adjustMood('hide', { affection: -6, patience: -18 });
      return { mood: 'hide', sitting: true, text: this.maybeSpeak('hide', { force: true }), duration: 4200, move: 'corner' };
    }

    if (this.pokeCount >= 4) {
      this.behavior = 'sulk';
      this.until = t + 14000;
      this.adjustMood('annoyed', { affection: -3, patience: -14 });
      return { mood: 'annoyed', sitting: false, text: this.maybeSpeak('annoyed', { minGapMs: 900 }), duration: 3400, move: 'away' };
    }

    if (this.pokeCount === 3) {
      this.behavior = 'sit';
      this.until = t + 3500;
      this.adjustMood('curious', { patience: -4 });
      return { mood: 'curious', sitting: true, text: this.maybeSpeak('curious', { minGapMs: 900 }), duration: 3000, move: 'stop' };
    }

    this.behavior = 'idle';
    this.until = t + 3000;
    this.adjustMood('happy', { affection: 2 });
    return { mood: 'happy', sitting: false, text: this.maybeSpeak('greet', { minGapMs: 900 }), duration: 2600, move: null };
  }

  onDragEnd() {
    const t = this.now();
    this.adjustMood(null, { patience: -8 });
    const canEscape = t - this.lastEscapeAt > 10000;
    const chance = this.moodState.patience < 60 ? 0.55 : 0.35;
    if (canEscape && this.random() < chance) {
      this.lastEscapeAt = t;
      this.behavior = 'escape';
      this.until = t + 9000;
      this.adjustMood('annoyed', { affection: -2 });
      return { mood: 'annoyed', sitting: false, text: this.maybeSpeak('escape', { minGapMs: 1200 }), duration: 3000, move: 'away' };
    }
    this.behavior = 'idle';
    this.target = null;
    this.until = t + 3000;
    this.adjustMood('surprise', {});
    return { mood: 'surprise', sitting: false, text: this.maybeSpeak('drag', { minGapMs: 1200 }), duration: 2500, move: 'stop' };
  }

  onCare(action) {
    const t = this.now();
    this.pokeCount = 0;
    this.target = null;
    if (action === 'pat') {
      this.behavior = 'sit';
      this.until = t + 4500;
      const m = this.adjustMood('happy', { affection: 12, patience: 22 });
      return { mood: 'happy', sitting: true, text: this.maybeSpeak('pat', { force: true }), reply: 'You patted Mochi! Affection ' + m.affection + '/100.' };
    }
    if (action === 'snack') {
      this.behavior = 'idle';
      this.until = t + 4500;
      const m = this.adjustMood('dance', { affection: 15, patience: 25, energy: 25 });
      return { mood: 'dance', sitting: false, text: this.maybeSpeak('snack', { force: true }), reply: 'Snack delivered! Affection ' + m.affection + '/100.' };
    }
    if (action === 'apologize') {
      this.behavior = 'idle';
      this.until = t + 4500;
      this.adjustMood('happy', { affection: 8, patience: 40 });
      return { mood: 'happy', sitting: false, text: this.maybeSpeak('forgive', { force: true }), reply: 'Mochi forgave you!' };
    }
    if (action === 'dance') {
      this.behavior = 'dance';
      this.until = t + 4500;
      this.adjustMood('dance', { affection: 6, energy: -5 });
      return { mood: 'dance', sitting: false, text: this.maybeSpeak('dance', { force: true }), reply: 'Mochi did a happy dance!' };
    }
    if (action === 'nap') {
      this.behavior = 'sleep';
      this.until = t + 45000;
      this.adjustMood('sleeping', { energy: 30 });
      return { mood: 'sleeping', sitting: true, text: this.maybeSpeak('nap', { force: true }), reply: 'Mochi curled up for a nap.' };
    }
    const m = this.snapshot();
    return { mood: m.current, sitting: this.isSitting(), text: '', reply: 'Mood: ' + m.current + ' · Affection ' + m.affection + '/100 · Patience ' + m.patience + '/100 · Energy ' + m.energy + '/100.' };
  }

  isSitting() {
    return ['sit', 'peek', 'hide', 'cry', 'sleep', 'sulk'].includes(this.behavior);
  }

  tick(cursorActivity = false) {
    const t = this.now();
    const isNegative = ['annoyed', 'sulk', 'cry', 'hide'].includes(this.moodState.current);
    if (t < this.until) return null;

    if (isNegative) {
      this.adjustMood('sulk', { patience: 16 });
      if (this.moodState.patience >= 55) this.adjustMood('neutral', {});
    }

    // Visit near where the user is working to keep them company.
    if (cursorActivity && !isNegative && t - this.lastPeekAt > 14000) {
      this.lastPeekAt = t;
      this.behavior = 'peek';
      this.until = t + 5500;
      return { action: 'peek' };
    }

    // Mix up spontaneous companion moments instead of just walking/sitting forever.
    if (this.behavior === 'stroll' || this.behavior === 'escape' || this.behavior === 'hide') {
      const roll = this.random();
      if (!isNegative && roll < 0.22) {
        this.behavior = 'dance';
        this.until = t + 3600;
        return { action: 'dance', mood: 'dance' };
      }
      if (!isNegative && roll < 0.34) {
        this.behavior = 'sleep';
        this.until = t + 6500;
        return { action: 'nap', mood: 'sleeping' };
      }
      this.behavior = isNegative ? this.behavior : 'sit';
      this.until = t + 3200 + Math.floor(this.random() * 2800);
      const restMood = isNegative ? this.moodState.current : (this.random() < 0.45 ? 'curious' : 'happy');
      return { action: 'rest', mood: restMood };
    }

    // Gentle, natural stroll.
    this.behavior = 'stroll';
    this.until = t + 4200;
    return { action: 'stroll' };
  }

  chatter(pendingTasks, focusActive) {
    const t = this.now();
    const hour = new Date(t).getHours();
    if (t - this.lastAmbientAt < 18000) return { mood: this.moodState.current, text: '' };
    this.lastAmbientAt = t;

    if (['annoyed', 'sulk', 'cry', 'hide'].includes(this.moodState.current)) {
      return { mood: this.moodState.current, text: this.maybeSpeak('chatterGrumpy', { minGapMs: 12000 }) };
    }
    if (focusActive) return { mood: 'peek', text: this.maybeSpeak('peek', { minGapMs: 12000 }) };

    const roll = this.random();
    // Mostly fun entertainment (jokes, thoughts, cozy banter); occasional gentle task mention.
    if (roll < 0.32) return { mood: 'happy', text: this.maybeSpeak('joke', { minGapMs: 12000 }) };
    if (roll < 0.6) return { mood: 'curious', text: this.maybeSpeak('thought', { minGapMs: 12000 }) };
    if (pendingTasks.length && roll < 0.72) {
      const task = pendingTasks[Math.floor(this.random() * pendingTasks.length)];
      const line = 'By the way ' + (this.userName || 'friend') + ', "' + task.text.slice(0, 34) + '" is still on your list!';
      if (!this.recentLines.includes(line) && t - this.lastSpeechAt >= 12000) {
        this.lastSpeechAt = t;
        this.recentLines.push(line);
        return { mood: 'curious', text: line };
      }
    }
    if (hour >= 22 || hour < 5) {
      return { mood: 'sleeping', text: this.format('It’s getting late, {name}… don’t forget to rest.') };
    }
    return { mood: 'happy', text: this.maybeSpeak('chatterHappy', { minGapMs: 12000 }) };
  }
}

module.exports = { MochiBrain, PHRASES };
