const pet = document.querySelector('#pet'), bubble = document.querySelector('#bubble');
let presses = [], down, dragging = false, bubbleTimer, moodTimer, idleTimer, lastClick = 0;
let walking = false, sitting = false, mood = 'neutral';

function paint() {
  pet.dataset.mood = mood;
  pet.classList.toggle('walking', walking && !sitting && mood === 'neutral');
  pet.classList.toggle('sitting', sitting);
}

function react(text, expression = 'happy', duration = 2800) {
  clearTimeout(moodTimer); clearTimeout(bubbleTimer);
  const allowed = ['happy', 'dance', 'annoyed', 'surprise', 'curious', 'cry', 'sulk', 'hide', 'peek', 'sleeping'];
  mood = allowed.includes(expression) ? expression : 'happy';
  sitting = ['cry', 'sulk', 'peek', 'hide'].includes(mood) || (sitting && mood === 'neutral');
  paint();
  if (text) {
    bubble.textContent = text;
    bubble.hidden = false;
    bubbleTimer = setTimeout(() => { bubble.hidden = true; }, Math.max(3600, duration));
  }
  if (mood !== 'sleeping') {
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
  if (dragging) { react('Hey! Stop moving me!', 'surprise', 2200); return; }
  const now = Date.now(); presses = presses.filter(t => now - t < 6500); presses.push(now);
  if (now - lastClick < 280) { window.buddy.call('open'); lastClick = 0; return; }
  lastClick = now;
  if (mood === 'cry') { react('Okay… I feel a bit better now.', 'happy', 3000); return; }
  if (presses.length >= 6) {
    react('Okay, that’s it! I’m going to sit and cry!', 'cry', 6500);
    window.buddy.call('mischief', { action: 'cry' });
    presses = [];
  } else if (presses.length === 5) {
    react('Hmph! I’m hiding now!', 'hide', 5000);
    window.buddy.call('mischief', { action: 'hide' });
  } else if (presses.length === 4) {
    react('Stop poking me, human!', 'annoyed', 3200);
    window.buddy.call('mischief', { action: 'annoyed' });
  } else if (presses.length === 3) {
    react('Hm? What do you want?', 'curious', 2600);
  } else {
    react(['Hi there!', 'Boop!'][presses.length - 1], 'happy', 2400);
  }
});
pet.addEventListener('pointercancel', () => { down = null; window.buddy.call('drag-end'); });
pet.addEventListener('contextmenu', e => { e.preventDefault(); window.buddy.call('open'); });
pet.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); window.buddy.call('open'); } });

window.buddy.on(({ event, data }) => {
  if (event === 'reaction') react(data.text, data.mood, data.duration || 3200);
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
