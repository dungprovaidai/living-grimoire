// Pointer: a wisp on the page, hover names, and clicks that cast.
import * as THREE from 'three';
import { pageY, PAGE } from './core/layout.js';

export function createInteraction({ dom, camera, director, rig, magic, shared, bookRoot, ui }) {
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2(9, 9);
  const hitPoint = new THREE.Vector3();
  const local = new THREE.Vector3();
  const inverse = new THREE.Matrix4();
  const localRay = new THREE.Ray();
  const sphere = new THREE.Sphere();
  const tmp = new THREE.Vector3();
  let pointer = { x: 0, y: 0, inside: false };
  let down = null;
  let hovered = null;

  // An invisible copy of the open pages to cast onto.
  const geo = new THREE.PlaneGeometry(PAGE.halfW * 2, PAGE.halfD * 2, 40, 2);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, pageY(pos.getX(i)) + 0.06);
  geo.computeBoundingSphere();
  const surface = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));

  const probe = () => {
    const realm = director.ready;
    ray.setFromCamera(ndc, camera);
    bookRoot.updateMatrixWorld();
    inverse.copy(bookRoot.matrixWorld).invert();
    localRay.copy(ray.ray).applyMatrix4(inverse);
    ray.ray.copy(localRay);
    surface.updateMatrixWorld();
    const hits = ray.intersectObject(surface, false);
    const page = hits.length ? hits[0].point : null;
    let object = null;
    let best = Infinity;
    if (realm) {
      for (const it of realm.interactables) {
        const c = it.follow ? it.follow(it.center) : it.center;
        sphere.set(c, it.radius);
        if (localRay.intersectSphere(sphere, tmp)) {
          const d = tmp.distanceTo(localRay.origin);
          if (d < best) {
            best = d;
            object = it;
          }
        }
      }
    }
    return { page, object, realm };
  };

  const setNdc = (e) => {
    const r = dom.getBoundingClientRect();
    pointer = { x: e.clientX - r.left, y: e.clientY - r.top, inside: true };
    ndc.set((pointer.x / r.width) * 2 - 1, -(pointer.y / r.height) * 2 + 1);
  };

  dom.addEventListener('pointermove', (e) => {
    setNdc(e);
    rig.setPointer(ndc.x, ndc.y);
  });
  dom.addEventListener('pointerleave', () => {
    pointer.inside = false;
    rig.setPointer(0, 0);
  });
  dom.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    setNdc(e);
    down = { x: e.clientX, y: e.clientY, t: performance.now() };
  });
  window.addEventListener('pointerup', (e) => {
    if (!down || e.button !== 0) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    const quick = performance.now() - down.t < 500;
    down = null;
    if (moved > 6 || !quick) return;
    setNdc(e);
    click();
  });
  dom.addEventListener('dblclick', () => {
    if (!probe().page) rig.home();
  });

  const click = () => {
    const { page, object, realm } = probe();
    if (!realm) return null;
    ui.engaged();
    if (object) {
      object.onClick(page || object.center);
      if (object.view) rig.focus(tmp.copy(object.center), object.view);
      return object.name;
    }
    if (page) {
      realm.cast(page);
      return 'page';
    }
    if (rig.focused) rig.home();
    return null;
  };

  return {
    click,
    /** Cast as if clicking a point of the open page (keyboard and tests). */
    castAt(x, z) {
      const realm = director.ready;
      if (realm) realm.cast(new THREE.Vector3(x, pageY(x) + 0.06, z));
    },
    update() {
      if (!pointer.inside || down) {
        magic.setWisp(null);
        shared.cursor.value.set(100, 0, 100);
        if (hovered) {
          hovered = null;
          ui.tooltip(null);
        }
        dom.style.cursor = down ? 'grabbing' : 'grab';
        return;
      }
      const { page, object } = probe();
      if (page) {
        hitPoint.copy(page);
        shared.cursor.value.copy(hitPoint);
        magic.setWisp(local.copy(hitPoint));
      } else {
        shared.cursor.value.set(100, 0, 100);
        magic.setWisp(null);
      }
      hovered = object;
      ui.tooltip(object ? object.name : null, pointer.x, pointer.y);
      dom.style.cursor = object || page ? 'pointer' : 'grab';
    },
  };
}
