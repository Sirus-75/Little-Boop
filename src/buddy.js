// Thin renderer view: reports user input to the main-process MochiBrain
// and renders the exact mood, posture, walking, and bubble state sent back.
const pet = document.querySelector('#pet');
const bubble = document.querySelector('#bubble');
let down = null, dragging = false, lastClick = 0, bubbleTimer = null;
let walking = false, sitting = false, mood = 'neutral';

function paint() {
  pet.dataset.mood = mood;
  pet.classList.toggle('walking', walking && !sitting);
  pet.classList.toggle('sitting', sitting);
}

function showState({ mood: nextMood, sitting: nextSit, text, duration = 3200 } = {}) {
  if (typeof nextMood === 'string') mood = nextMood;
  if (typeof nextSit === 'boolean') sitting = nextSit;
  paint();
  if (text) {
    clearTimeout(bubbleTimer);
    bubble.textContent = text;
    bubble.hidden = false;
    bubbleTimer = setTimeout(() => { bubble.hidden = true; }, Math.max(2400, Math.min(duration, 6500)));
  }
}

pet.addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  down = { x: e.screenX, y: e.screenY };
  dragging = false;
  pet.setPointerCapture(e.pointerId);
  window.buddy.call('drag-start');
});

pet.addEventListener('pointermove', e => {
  if (!down) return;
  if (Math.hypot(e.screenX - down.x, e.screenY - down.y) > 6) dragging = true;
  if (dragging) window.buddy.call('drag-move');
});

pet.addEventListener('pointerup', () => {
  if (!down) return;
  const wasDrag = dragging;
  down = null;
  dragging = false;
  if (wasDrag) {
    window.buddy.call('drag-end');
    return;
  }
  const now = Date.now();
  if (now - lastClick < 280) {
    lastClick = 0;
    window.buddy.call('open');
    return;
  }
  lastClick = now;
  window.buddy.call('poke');
});

pet.addEventListener('pointercancel', () => {
  if (!down) return;
  down = null;
  dragging = false;
  window.buddy.call('drag-cancel');
});

pet.addEventListener('contextmenu', e => { e.preventDefault(); window.buddy.call('open'); });
pet.addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); window.buddy.call('open'); }
});

window.buddy.on(({ event, data }) => {
  if (event === 'reaction' || event === 'brain') showState(data);
  if (event === 'appearance') document.body.dataset.skin = data;
  if (event === 'hood') document.body.dataset.hood = data ? 'up' : 'down';
  if (event === 'sit') { sitting = !!data; paint(); }
  if (event === 'walking') {
    walking = !!data.active;
    pet.classList.toggle('walking-left', data.direction < 0);
    // Keep persistent moods (annoyed/sulk/cry/hide/peek) intact while walking!
    if (walking) sitting = false;
    paint();
  }
  if (event === 'cursor') {
    const eye = document.querySelector(mood === 'peek' ? '.face-peek' : '.face-normal');
    if (eye) eye.style.translate = Math.max(-3.5, Math.min(3.5, data.x * 3.5)) + 'px ' + Math.max(-2.5, Math.min(2.5, data.y * 2.5)) + 'px';
  }
});

paint();
window.buddy.call('state').then(s => {
  document.body.dataset.skin = s.settings.skin;
  document.body.dataset.hood = s.settings.hoodUp ? 'up' : 'down';
  if (s.mood && s.mood.current) showState({ mood: s.mood.current, sitting: ['cry', 'sulk', 'hide', 'sleeping'].includes(s.mood.current) });
});
