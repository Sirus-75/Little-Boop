const pet = document.querySelector('#pet'), bubble = document.querySelector('#bubble');
let presses = [], down, dragging = false, bubbleTimer, moodTimer, idleTimer, lastClick = 0, walking = false, mood = 'neutral';
function paint() { pet.dataset.mood = mood; pet.classList.toggle('walking', walking && mood === 'neutral'); }
function react(text, expression = 'happy') {
  clearTimeout(moodTimer); clearTimeout(bubbleTimer);
  mood = ['annoyed', 'dance', 'surprise', 'curious'].includes(expression) ? expression : 'happy';
  paint();
  if (text) { bubble.textContent = text; bubble.hidden = false; bubbleTimer = setTimeout(() => { bubble.hidden = true; }, 4200); }
  moodTimer = setTimeout(() => { mood = 'neutral'; paint(); }, 2400);
}
function awake() {
  clearTimeout(idleTimer);
  if (mood === 'sleeping') react('Oh! You’re back.', 'surprise');
  idleTimer = setTimeout(() => { if (!walking) { mood = 'sleeping'; paint(); } }, 120000);
}
pet.addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  down = { x:e.screenX, y:e.screenY }; dragging = false;
  pet.setPointerCapture(e.pointerId); window.buddy.call('drag-start'); awake();
});
pet.addEventListener('pointermove', e => {
  if (!down) return;
  if (Math.hypot(e.screenX-down.x,e.screenY-down.y)>5) dragging = true;
  if (dragging) window.buddy.call('drag-move');
});
pet.addEventListener('pointerup', () => {
  if (!down) return;
  down = null; window.buddy.call('drag-end');
  if (dragging) { react('Wheee! New spot!', 'surprise'); return; }
  const now = Date.now(); presses = presses.filter(t => now-t<5000); presses.push(now);
  if (now-lastClick<280) { window.buddy.call('open'); lastClick = 0; return; }
  lastClick = now;
  if (presses.length>=4) react('Hmph! Personal space, human!', 'annoyed');
  else if (presses.length===3) react('Hm? What do you want?', 'curious');
  else react(['Hi there!','Boop!'][presses.length-1]);
});
pet.addEventListener('pointercancel', () => { down = null; window.buddy.call('drag-end'); });
pet.addEventListener('contextmenu', e => { e.preventDefault(); window.buddy.call('open'); });
pet.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); window.buddy.call('open'); } });
window.buddy.on(({event,data}) => {
  if (event === 'reaction') react(data.text, data.mood);
  if (event === 'appearance') document.body.dataset.skin = data;
  if (event === 'hood') document.body.dataset.hood = data ? 'up' : 'down';
  if (event === 'walking') {
    walking = data.active; pet.classList.toggle('walking-left', data.direction < 0);
    if (walking && mood === 'sleeping') mood = 'neutral'; paint();
  }
  if (event === 'cursor') {
    const eye = document.querySelector('.face-normal');
    eye.style.translate = Math.max(-3,Math.min(3,data.x*3)) + 'px ' + Math.max(-2,Math.min(2,data.y*2)) + 'px';
  }
});
awake(); paint();
window.buddy.call('state').then(s => { document.body.dataset.skin = s.settings.skin; document.body.dataset.hood = s.settings.hoodUp ? 'up' : 'down'; });
