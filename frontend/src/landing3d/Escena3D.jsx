// Escena 3D de la landing: una cancha de pádel que la cámara recorre según el scroll.
// Todo es geometría procedural (sin modelos ni texturas externas). Se carga con React.lazy.
// `progreso` es un ref { current: 0..1 } que actualiza el scroll de la página (sin re-renders).
import { Canvas, useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { useEffect, useMemo, useRef } from 'react';

const COL = {
  piso: '#2867c7', borde: '#173f7f', fondo: '#06142c', suelo: '#0b1f41',
  pelota: '#e1fb4b', cesped: '#22b26e', libre: '#d9e6fa', oscuro: '#102e5e', metal: '#1b2433',
};

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const suave = (t) => t * t * (3 - 2 * t);
const tramo = (p, a, b) => suave(clamp((p - a) / (b - a)));

// Recorrido de cámara: en cada punto del scroll, desde dónde mira y hacia dónde.
const CAMARA = [
  { p: 0.0, pos: [15, 12, 16], mira: [0, 0, 0] },
  { p: 0.14, pos: [12, 9, 14], mira: [0, 0.5, 0] },
  { p: 0.32, pos: [2.2, 2.6, 9.5], mira: [-3.6, 2.2, 0] },
  { p: 0.5, pos: [3.5, 3.4, 11], mira: [2, 1.6, 0] },
  { p: 0.62, pos: [5.2, 3, 9.5], mira: [3.5, 2.2, 1] },
  { p: 0.82, pos: [0, 8, 21], mira: [0, 1.5, 0] },
  { p: 1.0, pos: [0, 20, 22], mira: [0, 0, 0] },
];

function puntoCamara(p, pos, mira) {
  let i = 0;
  while (i < CAMARA.length - 2 && p > CAMARA[i + 1].p) i++;
  const a = CAMARA[i], b = CAMARA[i + 1];
  const t = suave(clamp((p - a.p) / (b.p - a.p)));
  pos.set(...a.pos).lerp(new THREE.Vector3(...b.pos), t);
  mira.set(...a.mira).lerp(new THREE.Vector3(...b.mira), t);
}

// Textura dibujada en un <canvas> (para textos dentro de la escena).
function useTextura(ancho, alto, dibujar) {
  const tex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = ancho; c.height = alto;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, [ancho, alto]);
  useEffect(() => {
    const pintar = () => { const ctx = tex.image.getContext('2d'); ctx.clearRect(0, 0, ancho, alto); dibujar(ctx, ancho, alto); tex.needsUpdate = true };
    pintar();
    // repinta cuando terminan de cargar las fuentes Barlow
    document.fonts?.ready.then(pintar).catch(() => {});
    return () => tex.dispose();
  }, [tex]); // eslint-disable-line react-hooks/exhaustive-deps
  return tex;
}

function rectRedondo(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

/* ---------------- Cancha ---------------- */

function Linea({ x = 0, z = 0, largo, ancho = 0.08, rot = 0 }) {
  return (
    <mesh position={[x, 0.012, z]} rotation={[-Math.PI / 2, 0, rot]}>
      <planeGeometry args={[largo, ancho]} />
      <meshBasicMaterial color="#ffffff" />
    </mesh>
  );
}

function Vidrio({ position, size }) {
  return (
    <mesh position={position}>
      <boxGeometry args={size} />
      <meshPhysicalMaterial color="#bfe0ff" transparent opacity={0.16} roughness={0.05} metalness={0} depthWrite={false} />
    </mesh>
  );
}

function Reja({ position, size }) {
  return (
    <mesh position={position}>
      <boxGeometry args={size} />
      <meshBasicMaterial color="#8aa3c7" wireframe transparent opacity={0.22} />
    </mesh>
  );
}

function Cancha() {
  // pádel: 20 x 10 m. Eje X = largo, Z = ancho. Red en x = 0.
  const postes = [];
  for (const x of [-10, -6, -2, 2, 6, 10]) for (const z of [-5, 5]) postes.push([x, z]);
  return (
    <group>
      {/* suelo alrededor y piso de la cancha */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
        <planeGeometry args={[80, 80]} />
        <meshStandardMaterial color={COL.suelo} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[22, 12]} />
        <meshStandardMaterial color={COL.borde} roughness={0.9} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]} receiveShadow>
        <planeGeometry args={[20, 10]} />
        <meshStandardMaterial color={COL.piso} roughness={0.85} />
      </mesh>

      {/* líneas: perímetro, líneas de saque y central */}
      <Linea z={-5} largo={20} /><Linea z={5} largo={20} />
      <Linea x={-10} largo={10} rot={Math.PI / 2} /><Linea x={10} largo={10} rot={Math.PI / 2} />
      <Linea x={-6.95} largo={10} rot={Math.PI / 2} /><Linea x={6.95} largo={10} rot={Math.PI / 2} />
      <Linea largo={13.9} />

      {/* red */}
      <mesh position={[0, 0.46, 0]}>
        <boxGeometry args={[0.04, 0.88, 10]} />
        <meshBasicMaterial color="#ffffff" wireframe transparent opacity={0.55} />
      </mesh>
      <mesh position={[0, 0.9, 0]}>
        <boxGeometry args={[0.06, 0.06, 10.2]} />
        <meshStandardMaterial color="#ffffff" />
      </mesh>
      {[-5.15, 5.15].map(z => (
        <mesh key={z} position={[0, 0.5, z]} castShadow>
          <cylinderGeometry args={[0.06, 0.06, 1, 10]} />
          <meshStandardMaterial color={COL.metal} metalness={0.6} roughness={0.4} />
        </mesh>
      ))}

      {/* paredes de fondo de vidrio + reja arriba */}
      {[-10, 10].map(x => (
        <group key={x}>
          <Vidrio position={[x, 1.5, 0]} size={[0.06, 3, 10]} />
          <Reja position={[x, 3.5, 0]} size={[0.02, 1, 10]} />
        </group>
      ))}
      {/* laterales: vidrio en los primeros 4 m de cada lado, reja en el medio */}
      {[-5, 5].map(z => (
        <group key={z}>
          <Vidrio position={[-8, 1.5, z]} size={[4, 3, 0.06]} />
          <Vidrio position={[8, 1.5, z]} size={[4, 3, 0.06]} />
          <Reja position={[0, 1.5, z]} size={[12, 3, 0.02]} />
        </group>
      ))}
      {postes.map(([x, z]) => (
        <mesh key={`${x}${z}`} position={[x, 2, z]}>
          <boxGeometry args={[0.1, 4, 0.1]} />
          <meshStandardMaterial color={COL.metal} metalness={0.6} roughness={0.4} />
        </mesh>
      ))}
    </group>
  );
}

/* ---------------- Pelota ---------------- */

function Pelota({ progreso }) {
  const ref = useRef();
  const destino = useMemo(() => new THREE.Vector3(), []);
  useFrame((state, dt) => {
    const p = progreso.current, t = state.clock.elapsedTime, m = state.pointer;
    // reposo: flota sobre la cancha y sigue un poco al mouse
    const fx = 3 - tramo(p, 0.14, 0.3) * 4.2 + m.x * 2, fy = 3 + Math.sin(t * 1.6) * 0.35 + m.y * 0.8, fz = 1.5 + tramo(p, 0.14, 0.3) * 1.5 - m.y * 1.2;
    // tramo "seña": cruza la cancha picando
    const r = clamp((p - 0.4) / 0.24);
    const bx = -8 + r * 14, by = 0.32 + Math.abs(Math.sin(r * Math.PI * 4)) * 2.6 * (1 - r * 0.5), bz = 1.2;
    const w = tramo(p, 0.36, 0.42) * (1 - tramo(p, 0.66, 0.72));
    destino.set(fx + (bx - fx) * w, fy + (by - fy) * w, fz + (bz - fz) * w);
    ref.current.position.lerp(destino, w > 0.5 ? 0.35 : 0.08);
    ref.current.rotation.x += dt * (1.5 + w * 6);
    ref.current.rotation.z += dt * 0.8;
  });
  return (
    <group ref={ref} position={[3, 3, 1.5]}>
      <mesh castShadow>
        <sphereGeometry args={[0.32, 40, 40]} />
        <meshStandardMaterial color={COL.pelota} emissive={COL.pelota} emissiveIntensity={0.25} roughness={0.75} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.322, 0.012, 8, 48]} />
        <meshBasicMaterial color="#ffffff" />
      </mesh>
    </group>
  );
}

/* ---------------- Celular con grilla de turnos ---------------- */

const FILAS = 6, COLS = 3;
// orden en que se "reservan" los turnos al scrollear (fijo para que no salte)
const ORDEN = [7, 2, 13, 9, 0, 16, 4, 11, 14, 5, 1, 17, 8, 12, 3, 15, 10, 6];

function Celular({ progreso, movil }) {
  const ref = useRef();
  const slots = useRef([]);
  const libre = useMemo(() => new THREE.Color(COL.libre), []);
  const ocupado = useMemo(() => new THREE.Color(COL.pelota), []);
  const pantalla = useTextura(512, 160, (ctx, w) => {
    ctx.fillStyle = COL.oscuro; ctx.fillRect(0, 0, w, 160);
    ctx.fillStyle = '#e1fb4b'; ctx.font = 'italic 800 64px "Barlow Condensed", sans-serif'; ctx.fillText('Cancha 2', 34, 78);
    ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.font = '600 34px Barlow, sans-serif'; ctx.fillText('Hoy · turnos libres', 34, 128);
  });
  useFrame((state) => {
    const p = progreso.current, t = state.clock.elapsedTime;
    const entra = tramo(p, 0.12, 0.28) * (1 - tramo(p, 0.46, 0.56));
    const g = ref.current;
    g.visible = entra > 0.01;
    g.position.set(-3.6, -4 + entra * 6.4 + Math.sin(t * 1.2) * 0.08, 0.6);
    g.rotation.set(0, 0.35 - (1 - entra) * 1.2 + state.pointer.x * 0.12, -0.06);
    // cuántos turnos quedaron reservados
    const n = Math.floor(tramo(p, 0.22, 0.42) * ORDEN.length);
    ORDEN.forEach((idx, k) => {
      const s = slots.current[idx]; if (!s) return;
      const lleno = k < n;
      s.material.color.lerp(lleno ? ocupado : libre, 0.2);
      s.scale.z = THREE.MathUtils.lerp(s.scale.z, lleno ? 2.2 : 1, 0.2);
    });
  });
  return (
    <group ref={ref} visible={false}>
      <RoundedBox args={[2.3, 4.6, 0.22]} radius={0.2} smoothness={4} castShadow>
        <meshStandardMaterial color="#0d1117" metalness={0.5} roughness={0.35} />
      </RoundedBox>
      <mesh position={[0, 0, 0.112]}>
        <planeGeometry args={[2.06, 4.3]} />
        <meshBasicMaterial color="#f4f8fe" />
      </mesh>
      <mesh position={[0, 1.78, 0.115]}>
        <planeGeometry args={[2.06, 0.64]} />
        <meshBasicMaterial map={pantalla} toneMapped={false} />
      </mesh>
      {Array.from({ length: FILAS * COLS }, (_, i) => {
        const c = i % COLS, f = Math.floor(i / COLS);
        return (
          <mesh key={i} ref={el => (slots.current[i] = el)} position={[-0.64 + c * 0.64, 1.1 - f * 0.56, 0.13]}>
            <boxGeometry args={[0.56, 0.44, 0.04]} />
            <meshStandardMaterial color={COL.libre} roughness={0.6} />
          </mesh>
        );
      })}
    </group>
  );
}

/* ---------------- Tarjeta "seña pagada" que se da vuelta ---------------- */

function TarjetaSena({ progreso }) {
  const ref = useRef();
  const frente = useTextura(512, 320, (ctx, w, h) => {
    rectRedondo(ctx, 0, 0, w, h, 36); ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.fillStyle = '#1f55a8'; ctx.font = '700 30px Barlow, sans-serif'; ctx.fillText('CANCHA 2 · HOY', 40, 70);
    ctx.fillStyle = '#0b1f41'; ctx.font = '800 130px "Barlow Condensed", sans-serif'; ctx.fillText('20:00', 36, 200);
    ctx.fillStyle = '#178f57'; ctx.font = '700 38px Barlow, sans-serif'; ctx.fillText('✓ Seña pagada', 40, 268);
  });
  const dorso = useTextura(512, 320, (ctx, w, h) => {
    rectRedondo(ctx, 0, 0, w, h, 36); ctx.fillStyle = '#102e5e'; ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.font = '700 30px Barlow, sans-serif'; ctx.fillText('CANCHA 2 · HOY', 40, 70);
    ctx.fillStyle = '#ffffff'; ctx.font = '800 130px "Barlow Condensed", sans-serif'; ctx.fillText('20:00', 36, 200);
    ctx.fillStyle = '#e1fb4b'; ctx.font = '700 38px Barlow, sans-serif'; ctx.fillText('⏳ Esperando seña…', 40, 268);
  });
  useFrame((state) => {
    const p = progreso.current, t = state.clock.elapsedTime;
    const entra = tramo(p, 0.42, 0.5) * (1 - tramo(p, 0.7, 0.76));
    const g = ref.current;
    g.visible = entra > 0.01;
    g.scale.setScalar(entra);
    g.position.set(3.5, 2.4 + Math.sin(t * 1.4) * 0.1, 1.5);
    // gira 180° (del dorso al frente) cuando la pelota termina de cruzar
    g.rotation.set(-0.05 + state.pointer.y * 0.1, Math.PI * (1 - tramo(p, 0.54, 0.62)) - 0.25 + state.pointer.x * 0.15, 0.04);
  });
  return (
    <group ref={ref} visible={false}>
      <mesh><planeGeometry args={[2.4, 1.5]} /><meshBasicMaterial map={frente} transparent toneMapped={false} /></mesh>
      <mesh rotation={[0, Math.PI, 0]}><planeGeometry args={[2.4, 1.5]} /><meshBasicMaterial map={dorso} transparent toneMapped={false} /></mesh>
    </group>
  );
}

/* ---------------- Fichas de funciones en órbita ---------------- */

function Ficha({ i, total, f, progreso, movil }) {
  const ref = useRef();
  const tex = useTextura(512, 320, (ctx, w, h) => {
    rectRedondo(ctx, 0, 0, w, h, 34); ctx.fillStyle = i % 2 ? '#ffffff' : '#e1fb4b'; ctx.fill();
    ctx.font = '64px sans-serif'; ctx.fillText(f.emoji, 34, 96);
    ctx.fillStyle = '#0b1f41'; ctx.font = 'italic 800 54px "Barlow Condensed", sans-serif'; ctx.fillText(f.titulo, 34, 175);
    ctx.fillStyle = '#173f7f'; ctx.font = '500 27px Barlow, sans-serif';
    // texto en 2 líneas como máximo
    const palabras = f.desc.split(' '); let linea = '', y = 225;
    for (const p of palabras) {
      if (ctx.measureText(linea + p).width > w - 68) { ctx.fillText(linea.trim(), 34, y); linea = ''; y += 34; if (y > 300) break }
      linea += p + ' ';
    }
    if (y <= 300) ctx.fillText(linea.trim(), 34, y);
  });
  useFrame((state) => {
    const p = progreso.current, t = state.clock.elapsedTime;
    const entra = tramo(p, 0.68 + i * 0.015, 0.78 + i * 0.015) * (1 - tramo(p, 0.95, 1));
    const g = ref.current;
    g.visible = entra > 0.01;
    const ang = (i / total) * Math.PI * 2 + p * 3 + t * 0.06;
    const radio = (movil ? 6 : 7.5) + (1 - entra) * 6;
    g.position.set(Math.cos(ang) * radio, 2.2 + Math.sin(t * 1.3 + i) * 0.25 + (1 - entra) * -3, Math.sin(ang) * radio);
    g.quaternion.copy(state.camera.quaternion); // siempre mirando a la cámara
    g.scale.setScalar(entra);
  });
  return (
    <mesh ref={ref} visible={false} renderOrder={10}>
      <planeGeometry args={[3.2, 2]} />
      {/* siempre por delante de postes y vidrios */}
      <meshBasicMaterial map={tex} transparent toneMapped={false} depthTest={false} />
    </mesh>
  );
}

/* ---------------- Cámara ---------------- */

function Camara({ progreso, movil }) {
  const pos = useMemo(() => new THREE.Vector3(), []);
  const mira = useMemo(() => new THREE.Vector3(), []);
  const miraActual = useRef(new THREE.Vector3());
  useFrame((state) => {
    puntoCamara(progreso.current, pos, mira);
    // en celular la pantalla es angosta: alejamos la cámara
    if (movil) pos.sub(mira).multiplyScalar(1.35).add(mira);
    pos.x += state.pointer.x * 0.9;
    pos.y += state.pointer.y * 0.5;
    state.camera.position.lerp(pos, 0.08);
    miraActual.current.lerp(mira, 0.08);
    state.camera.lookAt(miraActual.current);
  });
  return null;
}

// Suaviza el progreso del scroll para que la cámara no "salte" con la ruedita.
function Suavizar({ objetivo, progreso }) {
  useFrame(() => { progreso.current += (objetivo.current - progreso.current) * 0.1 });
  return null;
}

export default function Escena3D({ progreso: objetivo, funciones, activa = true }) {
  const progreso = useRef(objetivo.current);
  const movil = typeof window !== 'undefined' && window.innerWidth < 768;
  return (
    <Canvas
      shadows
      dpr={[1, movil ? 1.25 : 1.5]}
      frameloop={activa ? 'always' : 'never'}
      camera={{ position: [15, 12, 16], fov: movil ? 55 : 42, near: 0.1, far: 200 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      aria-hidden="true"
    >
      <color attach="background" args={[COL.fondo]} />
      <fog attach="fog" args={[COL.fondo, 28, 60]} />
      <ambientLight intensity={0.75} />
      <hemisphereLight args={['#b3cdf5', COL.suelo, 0.6]} />
      <directionalLight position={[8, 16, 6]} intensity={1.6} castShadow shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-14} shadow-camera-right={14} shadow-camera-top={10} shadow-camera-bottom={-10} />
      <pointLight position={[0, 6, 0]} intensity={20} color="#e1fb4b" distance={14} />

      <Suavizar objetivo={objetivo} progreso={progreso} />
      <Camara progreso={progreso} movil={movil} />
      <Cancha />
      <Pelota progreso={progreso} />
      <Celular progreso={progreso} movil={movil} />
      <TarjetaSena progreso={progreso} />
      {funciones.map((f, i) => <Ficha key={f.titulo} i={i} total={funciones.length} f={f} progreso={progreso} movil={movil} />)}
    </Canvas>
  );
}
