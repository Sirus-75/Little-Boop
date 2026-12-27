// Centralized behavior & emotion state machine for Mochi.
// One brain owns mood, speech cooldowns, deduplication, and movement goals
// so the renderer never fights or duplicates the main process.

const PHRASES = {
  greet: ['Oh, hi!', 'Boop!', 'Hehe, hey there!', 'Need something?', 'Hi human!'],
  curious: ['Hm? What’s up?', 'Need a hand with something?', 'Got a task for me?', 'Just poking me for fun?'],
  annoyed: ['Hey, personal space!', 'Stop poking me!', 'Careful… I’m losing patience.', 'Seriously? Again?'],
  hide: ['Hmph. I’m hiding in the corner.', 'Don’t talk to me right now.', 'Going somewhere quiet.'],
  cry: ['*sniffs* That was mean…', 'I’m gonna sit here and cry…', 'Okay… my feelings are hurt.'],
  forgive: ['*sniffs* …okay, I forgive you.', 'Hmph. You’re lucky I’m cute.', 'Fine… we’re good again.'],
  drag: ['Whoa, careful!', 'Hands off the hoodie!', 'Easy! Not a folder!'],
  escape: ['Nope, I prefer this spot.', 'Hmph. Moving myself back.', 'I’ll sit where I want, thanks.'],
  peek: ['Watcha working on?', 'I’m keeping an eye on you…', 'No slacking! Keep going.', 'Ooh, looks busy.'],
  pat: ['*purrs softly* That’s nice.', 'Hehe, okay… I like that.', 'More headpats later, deal?'],
  snack: ['YUM! Snack time!', 'Best human ever!', 'Nom nom! Instantly forgiven!'],
  dance: ['Wiggle wiggle!', 'Tiny paw party!', 'Look at me go!'],
  nap: ['Zzz… five more minutes…', 'Hoodie nap mode…'],
  chatterHappy: ['One small step at a time.', 'You’re doing great today!', 'Just chilling in your corner.'],
  chatterGrumpy: ['Hmph. Still slightly mad.', 'Maybe a snack would help…', 'Are we actually working today?']
};

function clamp(n, min = 0, max = 100) {
  return Math.max(min, Math.min(max, Math.round(Number(n) || 0)));
}

class MochiBrain {
  constructor(moodState, { now = () => Date.now(), random = Math.random } = {}) {
    this.now = now;
    this.random = random;
    this.moodState = moodState || { current: 'happy', affection: 65, patience: 100, energy: 85, updated: now() };
    this.behavior = 'idle'; // idle | stroll | sit | peek | escape | hide | cry | sleep
    this.target = null;
    this.speed = 70;
    this.until = now() + 3000;
    this.lastSpeechAt = 0;
    this.lastEscapeAt = 0;
    this.lastPeekAt = 0;
    this.lastPokeAt = 0;
    this.pokeCount = 0;
    this.recentLines = [];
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
    const line = list[Math.floor(this.random() * list.length)];
    this.recentLines.push(line);
    if (this.recentLines.length > 16) this.recentLines.shift();
    return line;
  }

  maybeSpeak(category, { minGapMs = 6000, force = false } = {}) {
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

    // Gentle click cheers Mochi up when crying or sulking instead of making it worse.
    if (this.behavior === 'cry' || this.moodState.current === 'cry') {
      this.pokeCount = 0;
      this.behavior = 'idle';
      this.target = null;
      this.until = t + 6000;
      this.adjustMood('happy', { affection: 8, patience: 25 });
      return { mood: 'happy', sitting: false, text: this.maybeSpeak('forgive', { force: true }), duration: 4000, move: null };
    }

    if (this.pokeCount >= 6 || this.moodState.patience <= 15) {
      this.pokeCount = 0;
      this.behavior = 'cry';
      this.target = null;
      this.until = t + 45000;
      this.adjustMood('cry', { affection: -10, patience: -25, energy: -8 });
      return { mood: 'cry', sitting: true, text: this.maybeSpeak('cry', { force: true }), duration: 5000, move: 'stop' };
    }

    if (this.pokeCount === 5 || this.moodState.patience <= 30) {
      this.behavior = 'hide';
      this.until = t + 35000;
      this.adjustMood('hide', { affection: -6, patience: -18 });
      return { mood: 'hide', sitting: true, text: this.maybeSpeak('hide', { force: true }), duration: 4500, move: 'corner' };
    }

    if (this.pokeCount >= 4) {
      this.behavior = 'sulk';
      this.until = t + 22000;
      this.adjustMood('annoyed', { affection: -3, patience: -14 });
      return { mood: 'annoyed', sitting: false, text: this.maybeSpeak('annoyed', { minGapMs: 2200 }), duration: 3800, move: 'away' };
    }

    if (this.pokeCount === 3) {
      this.behavior = 'sit';
      this.until = t + 6000;
      this.adjustMood('curious', { patience: -4 });
      return { mood: 'curious', sitting: true, text: this.maybeSpeak('curious', { minGapMs: 2200 }), duration: 3200, move: 'stop' };
    }

    this.behavior = 'idle';
    this.until = t + 5000;
    this.adjustMood('happy', { affection: 2 });
    return { mood: 'happy', sitting: false, text: this.maybeSpeak('greet', { minGapMs: 2200 }), duration: 2800, move: null };
  }

  onDragEnd() {
    const t = this.now();
    this.adjustMood(null, { patience: -8 });
    // Calm, occasional mischief: never spam-escape on every drag.
    const canEscape = t - this.lastEscapeAt > 20000;
    const chance = this.moodState.patience < 60 ? 0.45 : 0.25;
    if (canEscape && this.random() < chance) {
      this.lastEscapeAt = t;
      this.behavior = 'escape';
      this.until = t + 18000;
      this.adjustMood('annoyed', { affection: -2 });
      return { mood: 'annoyed', sitting: false, text: this.maybeSpeak('escape', { minGapMs: 2500 }), duration: 3200, move: 'away' };
    }
    this.behavior = 'idle';
    this.target = null;
    this.until = t + 7500;
    this.adjustMood('surprise', {});
    return { mood: 'surprise', sitting: false, text: this.maybeSpeak('drag', { minGapMs: 3000 }), duration: 2600, move: 'stop' };
  }

  onCare(action) {
    const t = this.now();
    this.pokeCount = 0;
    this.target = null;
    if (action === 'pat') {
      this.behavior = 'sit';
      this.until = t + 8000;
      const m = this.adjustMood('happy', { affection: 12, patience: 22 });
      return { mood: 'happy', sitting: true, text: this.maybeSpeak('pat', { force: true }), reply: 'You patted Mochi! Affection ' + m.affection + '/100.' };
    }
    if (action === 'snack') {
      this.behavior = 'idle';
      this.until = t + 7000;
      const m = this.adjustMood('dance', { affection: 15, patience: 25, energy: 25 });
      return { mood: 'dance', sitting: false, text: this.maybeSpeak('snack', { force: true }), reply: 'Snack delivered! Affection ' + m.affection + '/100.' };
    }
    if (action === 'apologize') {
      this.behavior = 'idle';
      this.until = t + 8000;
      this.adjustMood('happy', { affection: 8, patience: 40 });
      return { mood: 'happy', sitting: false, text: this.maybeSpeak('forgive', { force: true }), reply: 'Mochi forgave you!' };
    }
    if (action === 'dance') {
      this.behavior = 'idle';
      this.until = t + 5500;
      this.adjustMood('dance', { affection: 6, energy: -5 });
      return { mood: 'dance', sitting: false, text: this.maybeSpeak('dance', { force: true }), reply: 'Mochi did a happy dance!' };
    }
    if (action === 'nap') {
      this.behavior = 'sleep';
      this.until = t + 60000;
      this.adjustMood('sleeping', { energy: 30 });
      return { mood: 'sleeping', sitting: true, text: this.maybeSpeak('nap', { force: true }), reply: 'Mochi curled up for a nap.' };
    }
    const m = this.snapshot();
    return { mood: m.current, sitting: this.isSitting(), text: '', reply: 'Mood: ' + m.current + ' · Affection ' + m.affection + '/100 · Patience ' + m.patience + '/100 · Energy ' + m.energy + '/100.' };
  }

  isSitting() {
    return ['sit', 'peek', 'hide', 'cry', 'sleep', 'sulk'].includes(this.behavior);
  }

  // Slowly recover patience & calm persistent negative moods once their timer completes.
  tick(cursorActivity = false) {
    const t = this.now();
    const isNegative = ['annoyed', 'sulk', 'cry', 'hide'].includes(this.moodState.current);
    if (t < this.until) return null;

    if (isNegative) {
      this.adjustMood('sulk', { patience: 12 });
      if (this.moodState.patience >= 55) {
        this.adjustMood('neutral', {});
      }
    }

    // Prioritize walking over to watch when the user is actively moving/clicking in a workspace.
    if (cursorActivity && !isNegative && t - this.lastPeekAt > 18000) {
      this.lastPeekAt = t;
      this.behavior = 'peek';
      this.until = t + 11000;
      return { action: 'peek' };
    }

    if (this.behavior === 'stroll' || this.behavior === 'escape' || this.behavior === 'hide') {
      this.behavior = isNegative ? this.behavior : 'sit';
      this.until = t + 9000 + Math.floor(this.random() * 7000);
      return { action: 'rest', mood: isNegative ? this.moodState.current : (this.random() < 0.35 ? 'curious' : 'neutral') };
    }

    // Start a gentle short stroll.
    this.behavior = 'stroll';
    this.until = t + 5000;
    return { action: 'stroll' };
  }

  chatter(pendingTasks, focusActive) {
    const hour = new Date(this.now()).getHours();
    if (['annoyed', 'sulk', 'cry', 'hide'].includes(this.moodState.current)) {
      return { mood: this.moodState.current, text: this.maybeSpeak('chatterGrumpy', { minGapMs: 25000 }) };
    }
    if (focusActive) return { mood: 'peek', text: this.maybeSpeak('peek', { minGapMs: 25000 }) };
    if (pendingTasks.length && this.random() < 0.55) {
      const task = pendingTasks[Math.floor(this.random() * pendingTasks.length)];
      const line = 'Psst! "' + task.text.slice(0, 38) + '" is still waiting.';
      if (!this.recentLines.includes(line) && this.now() - this.lastSpeechAt >= 25000) {
        this.lastSpeechAt = this.now();
        this.recentLines.push(line);
        if (this.recentLines.length > 16) this.recentLines.shift();
        return { mood: 'curious', text: line };
      }
    }
    if (hour >= 22 || hour < 5) {
      const line = 'It’s getting late… don’t forget to rest.';
      if (!this.recentLines.includes(line) && this.now() - this.lastSpeechAt >= 25000) {
        this.lastSpeechAt = this.now();
        this.recentLines.push(line);
        return { mood: 'sleeping', text: line };
      }
    }
    return { mood: 'happy', text: this.maybeSpeak('chatterHappy', { minGapMs: 25000 }) };
  }
}

module.exports = { MochiBrain, PHRASES };
