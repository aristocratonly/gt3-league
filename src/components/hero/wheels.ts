import * as THREE from "three";

export type Wheel = { pivot: THREE.Group; base: THREE.Quaternion; r: number };

/**
 * В оптимизированной модели колёса слиты в общие меши по материалу.
 * Находим 4 колеса по шинам и выносим треугольники каждого в отдельную
 * группу с центром на оси, чтобы их можно было вращать.
 * Вызывать после нормализации, пока scene без родителя.
 */
export function rigWheels(scene: THREE.Object3D): Wheel[] {
  scene.updateMatrixWorld(true);
  let tyre: THREE.Mesh | null = null;
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && /tyre|tire/i.test((m.material as THREE.Material).name)) tyre = m;
  });
  if (!tyre) return [];
  const t = tyre as THREE.Mesh;
  const v = new THREE.Vector3();
  const tp = t.geometry.attributes.position;
  const all = new THREE.Box3().setFromObject(t);
  const c = all.getCenter(new THREE.Vector3());
  const boxes = [0, 1, 2, 3].map(() => new THREE.Box3());
  for (let i = 0; i < tp.count; i++) {
    v.fromBufferAttribute(tp, i).applyMatrix4(t.matrixWorld);
    boxes[(v.x > c.x ? 1 : 0) + (v.z > c.z ? 2 : 0)].expandByPoint(v);
  }
  const ws = boxes.filter((b) => !b.isEmpty()).map((b) => {
    const s = b.getSize(new THREE.Vector3());
    return { c: b.getCenter(new THREE.Vector3()), r: s.y / 2, hw: s.z / 2 };
  });
  if (ws.length !== 4) return [];

  const skip = /carpaint|banner|window|glass|int_|belt|display|led|mirror|light|net|steer|decal|weld|dash|grid/i;
  const meshes: THREE.Mesh[] = [];
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && !skip.test((m.material as THREE.Material).name)) meshes.push(m);
  });

  const S = scene.matrixWorld.clone();
  const Sinv = S.clone().invert();
  const pivots = ws.map((w) => {
    const pivot = new THREE.Group();
    new THREE.Matrix4().multiplyMatrices(Sinv, new THREE.Matrix4().makeTranslation(w.c.x, w.c.y, w.c.z))
      .decompose(pivot.position, pivot.quaternion, pivot.scale);
    return pivot;
  });

  const a = new THREE.Vector3();
  const inWheel = (p: THREE.Vector3, w: (typeof ws)[number]) =>
    Math.abs(p.z - w.c.z) < w.hw * 1.5 && Math.hypot(p.x - w.c.x, p.y - w.c.y) < w.r * 1.01;

  for (const m of meshes) {
    const g = m.geometry;
    const pos = g.attributes.position;
    const idx = g.index;
    const n = idx ? idx.count : pos.count;
    const at = (k: number) => (idx ? idx.getX(k) : k);
    const world: THREE.Vector3[] = [];
    for (let i = 0; i < pos.count; i++) world.push(a.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).clone());
    const keep: number[] = [];
    const parts: number[][] = ws.map(() => []);
    for (let k = 0; k < n; k += 3) {
      const i0 = at(k), i1 = at(k + 1), i2 = at(k + 2);
      let hit = -1;
      for (let wi = 0; wi < ws.length; wi++) {
        if (inWheel(world[i0], ws[wi]) && inWheel(world[i1], ws[wi]) && inWheel(world[i2], ws[wi])) { hit = wi; break; }
      }
      (hit < 0 ? keep : parts[hit]).push(i0, i1, i2);
    }
    if (parts.every((p) => !p.length)) continue;
    g.setIndex(keep);
    parts.forEach((list, wi) => {
      if (!list.length) return;
      const ng = new THREE.BufferGeometry();
      for (const name of Object.keys(g.attributes)) ng.setAttribute(name, g.attributes[name]);
      ng.setIndex(list);
      const nm = new THREE.Mesh(ng, m.material);
      nm.castShadow = true;
      const T = new THREE.Matrix4().makeTranslation(ws[wi].c.x, ws[wi].c.y, ws[wi].c.z).invert();
      new THREE.Matrix4().multiplyMatrices(T, m.matrixWorld).decompose(nm.position, nm.quaternion, nm.scale);
      pivots[wi].add(nm);
    });
  }
  pivots.forEach((p) => scene.add(p));
  return pivots.map((pivot, i) => ({ pivot, base: pivot.quaternion.clone(), r: ws[i].r }));
}
