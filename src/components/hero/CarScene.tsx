"use client";
/* eslint-disable react-hooks/immutability -- three.js объекты сцены меняются напрямую в кадре, это нормально для R3F */

import { Suspense, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Html, Lightformer, useGLTF } from "@react-three/drei";
import { ProceduralCar } from "./ProceduralCar";
import { FOG, Track } from "./Track";
import { heroScroll } from "./scroll";
import { rigWheels, type Wheel } from "./wheels";

const wheelsRef: { current: Wheel[] } = { current: [] };

const HEADING = 0.62; // направление трассы и машины
const CAR_ROT = 1; // 1 или -1: куда смотрит нос
const MODEL = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/models/porsche.glb`;

function GltfCar() {
  const { scene } = useGLTF(MODEL);
  useEffect(() => {
    // useGLTF кэширует сцену между монтированиями. Повторный расчёт габаритов
    // захватил бы прокрученные колёса (их рамка больше) и поднял бы машину над дорогой,
    // поэтому подгонку считаем один раз и дальше только применяем.
    const fit = scene.userData.fit as { s: number; p: THREE.Vector3; ry: number } | undefined;
    if (fit) {
      scene.scale.setScalar(fit.s); scene.position.copy(fit.p); scene.rotation.set(0, fit.ry, 0);
      wheelsRef.current = scene.userData.wheels;
      for (const w of wheelsRef.current) w.pivot.quaternion.copy(w.base);
      return;
    }
    // убираем служебные объекты, которые раздувают габариты
    const junk: THREE.Object3D[] = [];
    scene.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (mat && /WorldGrid/i.test(mat.name)) junk.push(o);
    });
    junk.forEach((o) => o.removeFromParent());
    // считаем габариты без родителя: иначе в расчёт попадает въезд и поворот группы
    const parent = scene.parent;
    parent?.remove(scene);
    // сброс, чтобы повторный вызов эффекта не ломал масштаб
    scene.scale.setScalar(1); scene.position.set(0, 0, 0); scene.rotation.set(0, 0, 0);
    scene.updateMatrixWorld(true);
    // машина вдоль оси X, как у процедурной модели
    const raw = new THREE.Box3().setFromObject(scene).getSize(new THREE.Vector3());
    if (raw.z > raw.x) scene.rotation.y = Math.PI / 2 * CAR_ROT;
    scene.updateMatrixWorld(true);
    // нормализуем размер: длина ≈ 4.6
    const box = new THREE.Box3().setFromObject(scene);
    const size = box.getSize(new THREE.Vector3());
    const k = 4.6 / Math.max(size.x, size.z);
    scene.scale.setScalar(k);
    scene.updateMatrixWorld(true);
    const b2 = new THREE.Box3().setFromObject(scene);
    const c = b2.getCenter(new THREE.Vector3());
    scene.position.set(-c.x, -b2.min.y, -c.z);
    if (!scene.userData.wheels) scene.userData.wheels = rigWheels(scene);
    wheelsRef.current = scene.userData.wheels;
    scene.userData.fit = { s: k, p: scene.position.clone(), ry: scene.rotation.y };
    parent?.add(scene);
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true; m.receiveShadow = true;
      const mat = m.material as THREE.MeshStandardMaterial;
      if (mat?.map) mat.map.anisotropy = 8;
    });
  }, [scene]);
  return <primitive object={scene} />;
}

const draggingRef = { current: false };
function useDragging() { return draggingRef; }

const SPOTS: { pos: [number, number, number]; title: string; text: string }[] = [
  { pos: [-1.7, 0.95, 0], title: "Двигатель", text: "Оппозитная шестёрка 4,2 л, около 565 л.с. Мотор сзади, как у всех 911." },
  { pos: [-2.15, 1.45, 0.6], title: "Антикрыло", text: "Даёт прижимную силу в быстрых поворотах. Угол настраивается под трассу." },
  { pos: [1.45, 0.45, 1.05], title: "Колёса", text: "Слики 18 дюймов и центральная гайка. Пит-стоп со сменой шин занимает секунды." },
  { pos: [0.1, 1.4, 0], title: "Кокпит", text: "Каркас безопасности, сиденье по фигуре пилота и руль с кнопками радио и лимитера." },
];

function Hotspots() {
  const [open, setOpen] = useState<number | null>(null);
  const [hidden, setHidden] = useState(false);
  useFrame(() => {
    const h = heroScroll.p > 0.04;
    if (h !== hidden) { setHidden(h); if (h) setOpen(null); }
  });
  if (hidden) return null;
  return (
    <>
      {SPOTS.map((s, i) => (
        <Html key={i} position={s.pos} center zIndexRange={[20, 0]}>
          <div className="relative">
            <button
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setOpen(open === i ? null : i)}
              aria-label={s.title}
              className="grid h-7 w-7 place-items-center rounded-full border-2 border-white bg-[#d5001c]/80 text-sm font-bold text-white shadow-lg transition hover:scale-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
            >
              <span className="absolute inset-0 animate-ping rounded-full bg-white/30" />+
            </button>
            {open === i && (
              <div className="absolute left-9 top-1/2 w-64 -translate-y-1/2 rounded-md border border-white/15 bg-[#121417]/95 p-4 text-left shadow-2xl backdrop-blur">
                <p className="font-semibold text-white">{s.title}</p>
                <p className="mt-1 text-sm leading-relaxed text-[#b9bec6]">{s.text}</p>
              </div>
            )}
          </div>
        </Html>
      ))}
    </>
  );
}

const damp = THREE.MathUtils.damp;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => { const t = clamp01(x); return t * t * (3 - 2 * t); };

/**
 * Въезд по трассе, реакция на курсор и сценарий прокрутки:
 * камера облетает машину, в конце машина уезжает вдаль.
 * Все сглаживания зависят от времени кадра, поэтому не дёргаются при просадке FPS.
 */
function Rig({ reduced, drag, children }: { reduced: boolean; drag: React.MutableRefObject<number>; children: React.ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const { camera, pointer, size } = useThree();
  const t0 = useRef<number | null>(null);
  const dragging = useDragging();
  const st = useRef({ p: 0, px: 0, py: 0, spin: 0, prev: new THREE.Vector3() });
  useFrame((state, rawDt) => {
    const g = group.current;
    if (!g) return;
    const dt = Math.min(rawDt, 1 / 20);
    const s = st.current;
    if (t0.current == null) { t0.current = state.clock.elapsedTime; }
    const t = state.clock.elapsedTime - t0.current;

    s.p = damp(s.p, heroScroll.p, 8, dt);
    const orbit = smooth((s.p - 0.06) / 0.66);
    const swing = smooth((s.p - 0.68) / 0.14); // камера заходит за машину
    const away = smooth((s.p - 0.78) / 0.22); // машина уезжает

    // въезд: ease-out, без рывка в конце
    const intro = reduced ? 1 : Math.min(1, t / 4.6);
    const ease = 1 - Math.pow(1 - intro, 3);
    const d = THREE.MathUtils.lerp(-34, 0, ease) + away * away * 70;
    g.position.set(Math.cos(HEADING) * d, 0, -Math.sin(HEADING) * d);
    g.rotation.z = reduced ? 0 : -Math.sin(clamp01((intro - 0.55) / 0.45) * Math.PI) * 0.012;

    // колёса крутятся по реальной скорости машины
    const step = t === 0 ? 0 : g.position.distanceTo(s.prev);
    s.prev.copy(g.position);
    const r = wheelsRef.current[0]?.r ?? 0.34;
    s.spin -= step / Math.max(r, 0.05) * CAR_ROT;
    const qz = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), s.spin);
    for (const w of wheelsRef.current) w.pivot.quaternion.copy(w.base).multiply(qz);

    // разворот мышью с инерцией; при прокрутке машина выравнивается по трассе
    const idle = reduced ? 0 : Math.sin(t * 0.15) * 0.05 * ease * (1 - orbit);
    const target = HEADING + idle + drag.current * (1 - orbit);
    g.rotation.y = damp(g.rotation.y, target, 14, dt);
    if (!dragging.current) drag.current = damp(drag.current, 0, 1.2, dt);

    // камера: облёт вокруг машины по прокрутке + лёгкий параллакс от курсора
    s.px = damp(s.px, pointer.x, 7, dt);
    s.py = damp(s.py, pointer.y, 7, dt);
    const az = THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.65, -0.55, orbit), 2.15, swing) + s.px * 0.08 * (1 - away);
    const rad = THREE.MathUtils.lerp(9.3, 7.2, orbit) + away * 2;
    const h = THREE.MathUtils.lerp(2.1, 1.25, orbit) + away * 0.8 + s.py * 0.3;
    camera.position.set(Math.cos(az) * rad, h, Math.sin(az) * rad);
    const look = new THREE.Vector3(0, 0.65, 0).lerp(g.position.clone().setY(0.6), away * 0.85);
    camera.lookAt(look);

    // на широком экране машина справа от текста
    const shift = size.width > 900 ? -size.width * 0.2 * (1 - away * 0.6) : 0;
    const cam = camera as THREE.PerspectiveCamera;
    cam.setViewOffset(size.width, size.height, shift, size.height * 0.04, size.width, size.height);
  });
  return <group ref={group}>{children}</group>;
}

function Lights({ reduced }: { reduced: boolean }) {
  const key = useRef<THREE.SpotLight>(null);
  const t0 = useRef<number | null>(null);
  useFrame((s) => {
    if (t0.current == null) t0.current = s.clock.elapsedTime;
    const t = s.clock.elapsedTime - t0.current;
    // фары «загораются» с мерцанием
    const on = reduced ? 1 : t < 0.4 ? 0 : t < 0.55 ? 1 : t < 0.7 ? 0.2 : Math.min(1, (t - 0.7) * 2);
    if (key.current) key.current.intensity = 180 * on;
  });
  return (
    <>
      <ambientLight intensity={0.15} />
      <spotLight ref={key} position={[4, 6, 3]} angle={0.5} penumbra={0.9} intensity={0} castShadow shadow-mapSize={[1024, 1024]} color="#fff6ee" />
      <spotLight position={[-6, 3, -4]} angle={0.6} penumbra={1} intensity={60} color="#ff2a3a" />
    </>
  );
}

export default function CarScene({ onReady }: { onReady?: () => void }) {
  const drag = useRef(0);
  const last = useRef<number | null>(null);
  const [showSpots, setShowSpots] = useState(false);
  useEffect(() => { const t = setTimeout(() => setShowSpots(true), 3200); return () => clearTimeout(t); }, []);
  const [hasModel, setHasModel] = useState<boolean | null>(null);
  const [reduced] = useState(() =>
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  useEffect(() => {
    fetch(MODEL, { method: "HEAD" })
      .then((r) => setHasModel(r.ok && !(r.headers.get("content-type") ?? "").includes("text/html")))
      .catch(() => setHasModel(false));
  }, []);

  if (hasModel === null) return null;

  const down = (e: React.PointerEvent) => { last.current = e.clientX; draggingRef.current = true; (e.target as HTMLElement).setPointerCapture?.(e.pointerId); };
  const move = (e: React.PointerEvent) => {
    if (last.current == null) return;
    drag.current = THREE.MathUtils.clamp(drag.current + (e.clientX - last.current) * 0.006, -3.2, 3.2);
    last.current = e.clientX;
  };
  const up = () => { last.current = null; draggingRef.current = false; };

  return (
    <div className="h-full w-full cursor-grab touch-pan-y active:cursor-grabbing" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up}>
    <Canvas shadows dpr={[1, 1.5]} camera={{ position: [8.4, 2.1, 6.4], fov: 30, far: 2000 }}
      gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping }} onCreated={() => onReady?.()}>
      <fog attach="fog" args={[FOG, 25, 220]} />
      <hemisphereLight args={["#7d8bb8", "#1c2418", 0.6]} />
      <Lights reduced={reduced} />
      <Track heading={HEADING} />
      <Suspense fallback={null}>
        <Rig reduced={reduced} drag={drag}>{hasModel ? <GltfCar /> : <ProceduralCar />}{showSpots && <Hotspots />}</Rig>
        
        <Environment resolution={256} frames={1}>
          <Lightformer intensity={3} position={[0, 5, 0]} rotation-x={Math.PI / 2} scale={[12, 2, 1]} />
          <Lightformer intensity={2} position={[-6, 1, 0]} rotation-y={Math.PI / 2} scale={[10, 1.5, 1]} />
          <Lightformer intensity={2} position={[6, 1, 2]} rotation-y={-Math.PI / 2} scale={[10, 1.5, 1]} />
          <Lightformer intensity={1.5} color="#ff2236" position={[0, 1, -8]} scale={[20, 1, 1]} />
        </Environment>
      </Suspense>
    </Canvas>
    </div>
  );
}
