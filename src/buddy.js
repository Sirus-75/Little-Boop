const pet = document.querySelector('#pet'), bubble = document.querySelector('#bubble');
let presses = [], down, dragging = false, bubbleTimer, moodTimer, idleTimer, lastClick = 0;
let walking = false, sitting = false, mood = 'neutral';
const recentLines = [];
function pickFresh(options) {
  const pool = options.filter(x => !recentLines.includes(x));
  const choice = (pool.length ? pool : options)[Math.floor(Math.random() * (pool.length ? pool.length : options.length))];
  recentLines.push(choice);
  if (recentLines.length > 6) recentLines.shift();
  return choice;
}

function paint() {
  pet.dataset.mood = mood;
  pet.classList.toggle('walking', walking && !sitting && mood === 'neutral');
  pet.classList.toggle('sitting', sitting);
}

function react(text, expression = 'happy', duration = 2800, persistent = false) {
  clearTimeout(moodTimer); clearTimeout(bubbleTimer);
  const allowed = ['happy', 'dance', 'annoyed', 'surprise', 'curious', 'cry', 'sulk', 'hide', 'peek', 'sleeping'];
  mood = allowed.includes(expression) ? expression : 'happy';
  sitting = ['cry', 'sulk', 'peek', 'hide', 'sleeping'].includes(mood) || (sitting && mood === 'neutral');
  paint();
  if (text) {
    bubble.textContent = text;
    bubble.hidden = false;
    bubbleTimer = setTimeout(() => { bubble.hidden = true; }, Math.max(3600, Math.min(duration, 6500)));
  }
  if (!persistent && mood !== 'sleeping') {
    moodTimer = setTimeout(() => { mood = 'neutral'; sitting = false; paint(); }, duration);
  }
}

function awake() {
  clearTimeout(idleTimer);
  if (mood === 'sleeping') react('Oh! You’re back.', 'surprise');
  idleTimer = setTimeout(() => { if (!walking) { mood = 'sleeping'; sitting = true; paint(); } }, 180000);
}

pet.addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  down = { x: e.screenX, y: e.screenY }; dragging = false;
  pet.setPointerCapture(e.pointerId); window.buddy.call('drag-start'); awake();
});
pet.addEventListener('pointermove', e => {
  if (!down) return;
  if (Math.hypot(e.screenX - down.x, e.screenY - down.y) > 5) dragging = true;
  if (dragging) window.buddy.call('drag-move');
});
pet.addEventListener('pointerup', () => {
  if (!down) return;
  down = null; window.buddy.call('drag-end');
  if (dragging) {
    react(pickFresh(['Hey! Hands off the hoodie!', 'Whoa—no warning?!', 'Put me down, human!', 'Ew, don’t drag me like a file!']), 'surprise', 2400);
    return;
  }
  const now = Date.now(); presses = presses.filter(t => now - t < 6500); presses.push(now);
  if (now - lastClick < 280) { window.buddy.call('open'); lastClick = 0; return; }
  lastClick = now;
  if (mood === 'cry') {
    react(pickFresh(['*sniff* …okay, fine, I forgive you.', 'Hmph… you’re lucky I like you.', 'Mochi accepts your apology.']), 'happy', 3200);
    return;
  }
  if (presses.length >= 6) {
    react(pickFresh(['That’s it! I’m sitting down and crying!', 'Too mean… I’m gonna cry now…', 'Why are you like this?! *sniffs*']), 'cry', 6500);
    window.buddy.call('mischief', { action: 'cry' });
    presses = [];
  } else if (presses.length === 5) {
    react(pickFresh(['Hmph! I’m hiding in the corner!', 'Nope, done talking to you!', 'Bye! Going to sulk somewhere else!']), 'hide', 5000);
    window.buddy.call('mischief', { action: 'hide' });
  } else if (presses.length === 4) {
    react(pickFresh(['Stop poking me, human!', 'Excuse me—personal space!', 'One more poke and I’m leaving!']), 'annoyed', 3200);
    window.buddy.call('mischief', { action: 'annoyed' });
  } else if (presses.length === 3) {
    react(pickFresh(['Hm? What do you want?', 'Wait—why are you poking me?', 'Got a task for me or just bored?']), 'curious', 2800);
  } else {
    react(pickFresh(['Boop!', 'Hi there!', 'Hehe, hi!', 'What’s up?', 'Oh! Hey!']), 'happy', 2400);
  }
});
pet.addEventListener('pointercancel', () => { down = null; window.buddy.call('drag-end'); });
pet.addEventListener('contextmenu', e => { e.preventDefault(); window.buddy.call('open'); });
pet.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); window.buddy.call('open'); } });

window.buddy.on(({ event, data }) => {
  if (event === 'reaction') react(data.text, data.mood, data.duration || 3200, !!data.persistent);
  if (event === 'appearance') document.body.dataset.skin = data;
  if (event === 'hood') document.body.dataset.hood = data ? 'up' : 'down';
  if (event === 'sit') { sitting = !!data; paint(); }
  if (event === 'walking') {
    walking = data.active;
    pet.classList.toggle('walking-left', data.direction < 0);
    if (walking) {
      sitting = false;
      if (['sleeping', 'hide', 'sulk', 'cry', 'peek'].includes(mood)) mood = 'neutral';
    }
    paint();
  }
  if (event === 'cursor') {
    const eye = document.querySelector(mood === 'peek' ? '.face-peek' : '.face-normal');
    if (eye) eye.style.translate = Math.max(-3.5, Math.min(3.5, data.x * 3.5)) + 'px ' + Math.max(-2.5, Math.min(2.5, data.y * 2.5)) + 'px';
  }
});

awake(); paint();
window.buddy.call('state').then(s => {
  document.body.dataset.skin = s.settings.skin;
  document.body.dataset.hood = s.settings.hoodUp ? 'up' : 'down';
});
