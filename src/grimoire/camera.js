// Orbit controls plus cinematic moves layered on top.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CAMERA } from './core/layout.js';
import { ease, clamp, noise3 } from './core/math.js';

export function createCameraRig(camera, dom, { reducedMotion = false } = {}) {
  const controls = new OrbitControls(camera, dom);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.enablePan = false;
  controls.rotateSpeed = 0.62;
  controls.zoomSpeed = 0.75;
  controls.minDistance = 7.5;
  controls.maxDistance = 34;
  controls.minPolarAngle = 0.22;
  controls.maxPolarAngle = 1.46;
  controls.autoRotateSpeed = 0.55;

  const homeTarget = new THREE.Vector3(...CAMERA.target);
  const sph = new THREE.Spherical();
  const offset = new THREE.Vector3();
  const base = new THREE.Vector3();

  const fit = () => Math.max(1, 1.62 / Math.max(0.5, camera.aspect));
  const homeView = () => ({
    azimuth: CAMERA.azimuth,
    elevation: CAMERA.elevation,
    distance: CAMERA.distance * fit(),
    target: homeTarget.clone(),
  });

  const place = (view, target = controls.target) => {
    sph.set(view.distance, Math.PI / 2 - view.elevation, view.azimuth);
    offset.setFromSpherical(sph);
    camera.position.copy(target).add(offset);
    camera.lookAt(target);
  };

  const current = () => {
    offset.copy(camera.position).sub(controls.target);
    sph.setFromVector3(offset);
    return { azimuth: sph.theta, elevation: Math.PI / 2 - sph.phi, distance: sph.radius, target: controls.target.clone() };
  };

  let flight = null;
  let swoop = null;
  let shake = null;
  let focused = false;
  const parallax = new THREE.Vector2();
  const parallaxGoal = new THREE.Vector2();

  controls.target.copy(homeTarget);
  camera.fov = CAMERA.fov;
  camera.updateProjectionMatrix();
  place(homeView());
  base.copy(camera.position);
  controls.update();

  const flyTo = (view, duration = 1.8) => {
    const from = current();
    // Take the short way round.
    let d = view.azimuth - from.azimuth;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    flight = {
      from,
      to: { ...view, azimuth: from.azimuth + d, target: (view.target || homeTarget).clone() },
      t: 0,
      duration: reducedMotion ? 0.01 : duration,
    };
  };

  dom.addEventListener('pointerdown', () => { flight = null; });
  dom.addEventListener('wheel', () => { flight = null; }, { passive: true });

  return {
    controls,
    flyTo,
    get focused() { return focused; },
    get flying() { return !!flight; },
    home(duration = 1.6) {
      focused = false;
      flyTo(homeView(), duration);
    },
    focus(point, view) {
      focused = true;
      flyTo({
        azimuth: view?.azimuth ?? current().azimuth,
        elevation: view?.elevation ?? 0.52,
        distance: (view?.distance ?? 10.5) * fit(),
        target: point.clone(),
      }, 1.5);
    },
    intro() {
      if (reducedMotion) return;
      const h = homeView();
      place({ azimuth: h.azimuth + 1.15, elevation: 1.02, distance: h.distance * 1.75 }, homeTarget);
      base.copy(camera.position);
      flyTo(h, 3.6);
    },
    /** A slow push out and around while pages turn. */
    turnSwoop(direction, duration) {
      if (reducedMotion) return;
      swoop = { t: 0, duration, direction };
    },
    shake(amount, duration) {
      if (reducedMotion) return;
      shake = { amount, duration, t: 0 };
    },
    setPointer(x, y) {
      parallaxGoal.set(x, y);
    },
    setView(view) {
      flight = null;
      controls.target.copy(view.target || homeTarget);
      place({ ...homeView(), ...view });
      base.copy(camera.position);
      swoop = shake = null;
      controls.update();
      base.copy(camera.position);
    },
    homeView,
    refit() {
      if (!focused && !flight) {
        const c = current();
        const h = homeView();
        if (Math.abs(c.azimuth - h.azimuth) < 0.05 && Math.abs(c.elevation - h.elevation) < 0.05) {
          place(h);
          base.copy(camera.position);
        }
      }
    },
    update(dt, time) {
      // Undo last frame's cosmetic offsets before the controls read position.
      camera.position.copy(base);
      if (flight) {
        flight.t += dt;
        const k = ease.inOut(clamp(flight.t / flight.duration));
        const { from, to } = flight;
        controls.target.lerpVectors(from.target, to.target, k);
        place({
          azimuth: from.azimuth + (to.azimuth - from.azimuth) * k,
          elevation: from.elevation + (to.elevation - from.elevation) * k,
          distance: from.distance + (to.distance - from.distance) * k,
        });
        if (flight.t >= flight.duration) flight = null;
      }
      controls.update(dt);
      base.copy(camera.position);

      parallax.lerp(parallaxGoal, Math.min(1, dt * 3));
      offset.copy(camera.position).sub(controls.target);
      sph.setFromVector3(offset);
      if (!reducedMotion) {
        sph.theta += parallax.x * 0.028;
        sph.phi = clamp(sph.phi + parallax.y * 0.016, 0.15, 1.5);
      }
      // A slow breathing move while touring.
      if (controls.autoRotate && !reducedMotion) {
        sph.radius *= 0.99 + Math.sin(time * 0.23) * 0.05;
        sph.phi = clamp(sph.phi + Math.sin(time * 0.17) * 0.05, 0.15, 1.5);
      }
      if (swoop) {
        swoop.t += dt;
        const p = clamp(swoop.t / swoop.duration);
        const bell = Math.pow(Math.sin(p * Math.PI), 2);
        sph.radius *= 1 + bell * 0.13;
        sph.theta += bell * 0.2 * swoop.direction;
        sph.phi = clamp(sph.phi - bell * 0.1, 0.15, 1.5);
        if (p >= 1) swoop = null;
      }
      offset.setFromSpherical(sph);
      camera.position.copy(controls.target).add(offset);
      camera.lookAt(controls.target);
      if (shake) {
        shake.t += dt;
        const f = Math.max(0, 1 - shake.t / shake.duration);
        camera.position.x += (noise3(time * 31, 1) - 0.5) * shake.amount * f * 2;
        camera.position.y += (noise3(time * 29, 9) - 0.5) * shake.amount * f * 2;
        if (f <= 0) shake = null;
      }
    },
  };
}
