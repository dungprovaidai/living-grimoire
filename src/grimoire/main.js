import * as THREE from 'three';
import { createStage } from './scene/stage.js';
import { createBackdrop } from './scene/backdrop.js';
import { createPedestal } from './scene/pedestal.js';
import { createBook } from './scene/book.js';
import { createPageTurner } from './scene/pageTurn.js';
import { createMagic } from './scene/magic.js';
import { createCameraRig } from './camera.js';
import { createDirector } from './director.js';
import { createInteraction } from './interaction.js';
import { createUI } from './ui.js';
import { FireRealm } from './realms/fire.js';
import { OceanRealm } from './realms/ocean.js';
import { ForestRealm } from './realms/forest.js';
import { CosmicRealm } from './realms/cosmic.js';
import { FrostRealm } from './realms/frost/frost.js';
import { CHAPTERS } from './realms/atmospheres.js';

const params = new URLSearchParams(location.search);
const testing = params.has('test');
const reducedMotion = !testing && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const nextFrame = () => new Promise((r) => (testing ? setTimeout(r, 0) : requestAnimationFrame(() => setTimeout(r, 0))));

export async function boot() {
  const canvas = document.getElementById('stage');
  document.getElementById('retry-safe')?.addEventListener('click', () => {
    const url = new URL(location.href);
    url.searchParams.set('safe', '1');
    const chapter = document.body.dataset.realm;
    if (chapter) url.hash = chapter;
    location.href = url.href;
  });
  let ui;
  let director;
  let interaction;
  let rig;
  // Seconds into the current page of a guided tour, or null when not touring.
  let tour = null;
  ui = createUI({
    onSelect: (i) => director?.goTo(i),
    onStep: (d) => director?.step(d),
    onHome: () => { ui.stopTour(); rig?.home(); },
    onTour: (v) => {
      tour = v ? 0 : null;
      if (rig) rig.controls.autoRotate = v;
    },
    onSpell: (i) => director?.ready?.castSpell?.(i),
    onCast: () => interaction?.castAt((Math.random() - 0.5) * 3.6, (Math.random() - 0.3) * 2.2),
  });

  let stage;
  try {
    stage = createStage(canvas);
  } catch (err) {
    ui.fail('This grimoire needs WebGL 2. Try a current desktop version of Chrome, Edge, Firefox or Safari with hardware acceleration on.');
    throw err;
  }

  const shared = {
    time: { value: 0 },
    cursor: { value: new THREE.Vector3(100, 0, 100) },
  };
  const { scene, camera } = stage;
  await nextFrame();

  const backdrop = createBackdrop(shared);
  scene.add(backdrop.object);
  const pedestal = createPedestal();
  scene.add(pedestal.object);

  // Everything riding on the floating book.
  const bookRoot = new THREE.Group();
  scene.add(bookRoot);
  const book = createBook(stage.env);
  bookRoot.add(book.object);
  const turner = createPageTurner(book.textures);
  bookRoot.add(turner.object);
  const magic = createMagic(shared);
  bookRoot.add(magic.object);
  await nextFrame();

  rig = createCameraRig(camera, canvas, { reducedMotion });
  const ctx = { shared, env: stage.env, renderer: stage.renderer, shake: (a, d) => rig.shake(a, d) };
  const realms = [];
  for (const Realm of [FireRealm, OceanRealm, ForestRealm, CosmicRealm, FrostRealm]) {
    const realm = new Realm(ctx);
    bookRoot.add(realm.group);
    realms.push(realm);
    await nextFrame();
  }

  director = createDirector({
    realms, stage, rig, book, pedestal, backdrop, magic, turner,
    onChange: (i, animate) => ui.select(i, animate),
    onFrameAtmosphere: (atmo) => ui.accent(atmo.ui),
  });
  ctx.ui = ui;
  interaction = createInteraction({ dom: canvas, camera, director, rig, magic, shared, bookRoot, ui });
  canvas.addEventListener('pointerdown', () => ui.stopTour());

  const resize = () => {
    stage.resize();
    backdrop.uniforms.uAspect.value = camera.aspect;
    rig.refit();
  };
  window.addEventListener('resize', resize);
  resize();
  rig.setView(rig.homeView());

  // Render only the requested chapter. Hidden worlds and idle spells must not
  // compete for render targets or shader compilation on startup.
  const start = Math.max(0, CHAPTERS.findIndex((c) => `#${c.id}` === location.hash));
  director.jump(start);
  const fail = (err) => {
    console.error('[Grimoire]', err);
    stage.renderer.setAnimationLoop(null);
    ui.fail(`Rendering stopped: ${err?.message || err}. Try compatibility mode below.`);
  };
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    fail(new Error('WebGL context lost'));
  });
  canvas.addEventListener('webglcontextrestored', () => location.reload());

  let time = 0;
  const orb = new THREE.Vector3();
  const edge = new THREE.Vector3();
  /** Screen-space shadow that keeps the black hole black through the bloom. */
  const trackVoid = () => {
    const realm = director.realm;
    const out = stage.grade.uniforms.uVoid.value;
    if (!realm.voidOrb || realm.reveal < 0.5) {
      out.set(0, 0, 1, 0);
      return;
    }
    camera.updateMatrixWorld();
    realm.voidOrb.object.updateWorldMatrix(true, false);
    realm.voidOrb.object.getWorldPosition(orb);
    edge.setFromMatrixColumn(camera.matrixWorld, 1).multiplyScalar(realm.voidOrb.radius).add(orb);
    orb.project(camera);
    edge.project(camera);
    // Only the upper part is shaded; the accretion lanes cross below.
    out.set(orb.x * 0.5 + 0.5, orb.y * 0.5 + 0.5, Math.abs(edge.y - orb.y) * 0.5, (realm.reveal - 0.5) * 1.76);
  };
  const step = (dt) => {
    time += dt;
    shared.time.value = time;
    if (tour !== null && !director.busy) {
      tour += dt;
      if (tour > 10) {
        tour = 0;
        director.step(1);
      }
    }
    bookRoot.position.y = Math.sin(time * 0.85) * 0.028;
    director.update(dt, time);
    interaction.update();
    magic.update(dt, time);
    rig.update(dt, time);
    trackVoid();
    backdrop.uniforms.uShift.value.set(camera.position.x * 0.012, camera.position.y * 0.006);
    stage.grade.uniforms.uTime.value = time;
  };

  if (testing) {
    director.jump(start);
    step(0.016);
    window.__grimoire = {
      director, rig, stage, realms, interaction,
      advance(seconds, dt = 1 / 30) {
        const n = Math.max(1, Math.round(seconds / dt));
        for (let i = 0; i < n; i++) step(dt);
      },
      render() { stage.render(); },
    };
    ui.ready();
    stage.render();
    return;
  }

  // Validate and draw a complete first frame before hiding the loading UI.
  step(0.016);
  stage.render();
  director.open(start);
  rig.intro();
  ui.ready();

  const clock = new THREE.Timer();
  clock.connect?.(document);
  let frames = 0;
  let sampled = 0;
  stage.renderer.setAnimationLoop((now) => {
    clock.update(now);
    const raw = clock.getDelta();
    const dt = Math.min(raw, 1 / 20);
    try {
      step(dt);
      stage.render();
    } catch (err) {
      fail(err);
      return;
    }
    // If the machine struggles, trade a little sharpness for smoothness.
    if (time > 5 && raw < 0.25) {
      frames++;
      sampled += raw;
      if (sampled > 3) {
        if (frames / sampled < 40 && stage.quality > 0.62) stage.setQuality(stage.quality - 0.18);
        frames = 0;
        sampled = 0;
      }
    }
  });

  window.addEventListener('hashchange', () => {
    const i = CHAPTERS.findIndex((c) => `#${c.id}` === location.hash);
    if (i >= 0) director.goTo(i);
  });
}

export function openGrimoire() {
  return boot().catch((err) => {
    console.error(err);
    document.body.classList.remove('open');
    document.body.classList.add('failed');
    const text = document.getElementById('loader-text');
    if (text && !text.textContent.includes('WebGL')) text.textContent = `The grimoire could not be opened: ${err.message}`;
    document.getElementById('retry-safe')?.removeAttribute('hidden');
  });
}
