import { CHAPTERS } from './realms/atmospheres.js';
import { SPELLS } from './realms/frost/meta.js';

const SIGILS = {
  fire: '<path d="M16 4c1.5 5 8 8 8 15a8 8 0 0 1-16 0c0-3 1.5-5 3-6.5 0 2.5 1 4 2.5 4.5C12.500 11 15 8.500 16 4Z"/><path d="M16 27c-2.2 0-3.6-1.500-3.6-3.400 0-2.2 2.2-3.3 3.2-5.600 2 1.800 4 3.500 4 5.600 0 1.900-1.4 3.400-3.600 3.400Z"/>',
  ocean: '<path d="M4 19c3 0 4-8 11-9.500 5-1 9 1.5 9.500 5-2-2-5.500-1.8-6.5.5-.8 2 .6 4 3 4 2.500 0 4.5-1 7-2"/><path d="M4 25c3 0 3-2.500 6-2.500s3 2.500 6 2.500 3-2.500 6-2.500 3 2.500 6 2.500"/>',
  forest: '<path d="M16 28V13"/><path d="M16 19l-5-4M16 16l5-4.500"/><path d="M16 4c4 0 5 2.500 5 3.500 3 0 5 2.500 4 5.500 2.5 2 1 6.500-3 6-1 2-4.500 2-6 0-1.5 2-5 2-6 0-4 .500-5.500-4-3-6-1-3 1-5.500 4-5.500 0-1 1-3.500 5-3.500Z"/><path d="M11 28h10"/>',
  cosmic: '<circle cx="16" cy="16" r="5"/><path d="M5.500 22.500c-2.2-3.5 3-9.500 10.500-12.500 7.500-3 13-2 12 1.500-.8 3.200-6 7.600-12.500 10.300-5 2.100-8.800 2.300-10 .700Z"/><path d="M25 22v6M22 25h6M6 5v4M4 7h4"/>',
};

SIGILS.frost = '<path d="M16 3v26M5.500 9.500 26.500 22.500M5.500 22.500 26.500 9.500"/><path d="M12.500 5.500 16 9l3.500-3.500M12.500 26.500 16 23l3.500 3.500M4 13l4.500-.500L8 8M28 13l-4.500-.500.500-4.500M4 19l4.500.500L8 24M28 19l-4.500.500.500 4.500"/><circle cx="16" cy="16" r="2.200"/>';

const $ = (id) => document.getElementById(id);

export function createUI({ onSelect, onStep, onHome, onTour, onCast, onSpell }) {
  const seals = $('seals');
  const buttons = CHAPTERS.map((c, i) => {
    const b = document.createElement('button');
    b.className = 'seal';
    b.type = 'button';
    b.setAttribute('aria-label', `Turn to ${c.title}`);
    b.title = `${c.title} (${i + 1})`;
    b.innerHTML = `<span class="disc"><svg viewBox="0 0 32 32" aria-hidden="true">${SIGILS[c.id]}</svg></span><span class="name">${c.name}</span>`;
    b.addEventListener('click', () => onSelect(i));
    seals.appendChild(b);
    return b;
  });

  // The ice spells; only visible on the Frost page.
  const spellList = $('spells');
  const spellButtons = SPELLS.map((s, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'spell';
    b.title = `${s.name} (${s.key.toUpperCase()})`;
    b.setAttribute('aria-label', `Cast ${s.name}`);
    b.innerHTML = `<span class="glyph"><svg viewBox="0 0 32 32" aria-hidden="true">${s.sigil}</svg></span><span class="label">${s.name}</span><kbd>${s.key.toUpperCase()}</kbd>`;
    b.addEventListener('click', () => onSpell(i));
    spellList.appendChild(b);
    return b;
  });

  $('prev').addEventListener('click', () => onStep(-1));
  $('next').addEventListener('click', () => onStep(1));
  $('home').addEventListener('click', onHome);
  const tourBtn = $('tour');
  let touring = false;
  const setTour = (v) => {
    touring = v;
    tourBtn.setAttribute('aria-pressed', String(v));
    onTour(v);
  };
  tourBtn.addEventListener('click', () => setTour(!touring));
  $('hide').addEventListener('click', () => document.body.classList.toggle('bare'));
  const full = $('full');
  if (!document.fullscreenEnabled) full.hidden = true;
  full.addEventListener('click', () => {
    const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    if (p && p.catch) p.catch(() => { full.hidden = true; });
  });

  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    const spellAt = document.body.dataset.realm === 'frost' ? SPELLS.findIndex((s) => s.key === k) : -1;
    if (spellAt >= 0) onSpell(spellAt);
    else if (k >= '1' && k <= String(CHAPTERS.length)) onSelect(Number(k) - 1);
    else if (k === 'arrowright') onStep(1);
    else if (k === 'arrowleft') onStep(-1);
    else if (k === 'r' || k === 'escape') onHome();
    else if (k === 't') setTour(!touring);
    else if (k === 'h') document.body.classList.toggle('bare');
    else if (k === ' ') {
      if (e.target instanceof HTMLButtonElement) return;
      onCast();
    } else return;
    e.preventDefault();
  });

  const tip = $('tip');
  const heading = $('chapter');
  const title = $('chapter-title');
  const line = $('chapter-line');
  let tipName = null;
  let swapTimer = 0;
  let engagedOnce = false;

  return {
    select(i, animate) {
      buttons.forEach((b, k) => b.setAttribute('aria-current', k === i ? 'page' : 'false'));
      const c = CHAPTERS[i];
      const write = () => {
        document.body.dataset.realm = c.id;
        title.textContent = c.title;
        line.textContent = c.line;
        heading.classList.remove('turning');
      };
      clearTimeout(swapTimer);
      if (animate) {
        heading.classList.add('turning');
        swapTimer = setTimeout(write, 1300);
      } else write();
    },
    spell(i, name) {
      spellButtons.forEach((b, k) => b.classList.toggle('on', k === i));
      if (name) $('hint').classList.add('faded');
    },
    accent(color) {
      document.documentElement.style.setProperty('--accent', `#${color.getHexString()}`);
    },
    tooltip(name, x, y) {
      if (name !== tipName) {
        tipName = name;
        if (name) tip.textContent = name;
        tip.classList.toggle('show', !!name);
      }
      if (name) tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y - 38)}px) translateX(-50%)`;
    },
    engaged() {
      if (!engagedOnce) {
        engagedOnce = true;
        setTimeout(() => $('hint').classList.add('faded'), 2500);
      }
    },
    stopTour() {
      if (touring) setTour(false);
    },
    ready() {
      document.body.classList.add('open');
    },
    fail(message) {
      $('loader-text').textContent = message;
      document.body.classList.remove('open');
      document.body.classList.add('failed');
      $('retry-safe')?.removeAttribute('hidden');
    },
  };
}
