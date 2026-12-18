import { useEffect, useMemo, useRef, useState } from 'react';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { FURNITURE, type PlacedFurniture } from './furniture';

/**
 * The developer's furniture placement tool (dev only: RoomScene shows its button when given
 * `devCamera`, as /house-archicad is). Learners never see it.
 *
 *   - click a piece to select it (a ring marks it on the floor);
 *   - click or drag on the floor: the selected piece goes there (snapped to 5 cm);
 *   - arrow keys nudge it (Shift: further), Q / E turn it (Shift: finer), Esc lets go;
 *   - the panel shows each piece's place and turn, to type exact numbers in;
 *   - "Сохранить" writes them to placement.archicad.json (through the dev server, vite.config.ts),
 *     the room reloads with them, and his paths round the furniture follow.
 *
 * Positions are the game's units (penguin heights; x across, z toward the camera), turns degrees.
 */

export type Placement = Record<string, { x: number; z: number; rot: number }>;

/** Can it be moved here? The pieces the house model draws itself (the fireplace) stay put. */
export const movable = (p: PlacedFurniture) => !FURNITURE[p.kind].inShell;

/** The pieces with the edits so far laid over them. */
export function placed(pieces: readonly PlacedFurniture[], edits: Placement): PlacedFurniture[] {
  return pieces.map((p) => (edits[p.id] ? { ...p, ...edits[p.id] } : p));
}

const SNAP = 0.05;
const snap = (v: number) => Math.round(v / SNAP) * SNAP;
const deg = (r: number) => Math.round((r * 180) / Math.PI);
const rad = (d: number) => (d * Math.PI) / 180;

/** In the canvas: a ring round the selected piece, and the floor that takes the clicks and drags. */
export function PlacementFloor({ pieces, selected, onMove }: { pieces: readonly PlacedFurniture[]; selected: string | null; onMove: (x: number, z: number) => void }) {
  const dragging = useRef(false);
  const sel = pieces.find((p) => p.id === selected);
  const r = sel ? Math.max(FURNITURE[sel.kind].w, FURNITURE[sel.kind].d) / 2 + 0.1 : 0;
  const move = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    onMove(snap(e.point.x), snap(e.point.z));
  };
  return (
    <>
      {/* a big invisible floor, just over the real one: it catches the clicks while placing */}
      <mesh
        rotation-x={-Math.PI / 2}
        position={[0, 0.004, -3]}
        onPointerDown={(e) => {
          if (!selected) return;
          dragging.current = true;
          (e.target as Element | null)?.setPointerCapture?.(e.pointerId);
          move(e);
        }}
        onPointerMove={(e) => {
          if (dragging.current) move(e);
        }}
        onPointerUp={() => {
          dragging.current = false;
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <planeGeometry args={[60, 60]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      {sel && (
        <group position={[sel.x, 0.02, sel.z]}>
          <mesh rotation-x={-Math.PI / 2}>
            <ringGeometry args={[r, r + 0.04, 48]} />
            <meshBasicMaterial color="#ffd23f" toneMapped={false} depthTest={false} transparent opacity={0.95} />
          </mesh>
          {/* which way its front faces */}
          <mesh rotation-x={-Math.PI / 2} rotation-z={-sel.rot} position={[Math.sin(sel.rot) * (r + 0.12), 0, Math.cos(sel.rot) * (r + 0.12)]}>
            <circleGeometry args={[0.06, 3]} />
            <meshBasicMaterial color="#ffd23f" toneMapped={false} depthTest={false} />
          </mesh>
        </group>
      )}
    </>
  );
}

/** In the canvas: the camera straight down over the room, to lay it out like a plan. */
export function TopCamera({ x, z, height = 11 }: { x: number; z: number; height?: number }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  useEffect(() => {
    camera.position.set(x, height, z + 0.001);
    camera.up.set(0, 0, -1);
    camera.lookAt(x, 0, z);
    camera.fov = 50;
    camera.updateProjectionMatrix();
    return () => {
      camera.up.set(0, 1, 0);
    };
  }, [camera, x, z, height]);
  return null;
}

/** Keys while placing: nudge, turn, let go. */
export function usePlacementKeys(on: boolean, selected: string | null, nudge: (dx: number, dz: number, drot: number) => void, clear: () => void) {
  const ref = useRef(nudge);
  ref.current = nudge;
  useEffect(() => {
    if (!on) return;
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.tagName === 'INPUT') return;
      if (e.key === 'Escape') return clear();
      if (!selected) return;
      const step = e.shiftKey ? 0.25 : SNAP;
      const turn = rad(e.shiftKey ? 5 : 15);
      const map: Record<string, [number, number, number]> = {
        ArrowLeft: [-step, 0, 0],
        ArrowRight: [step, 0, 0],
        ArrowUp: [0, -step, 0],
        ArrowDown: [0, step, 0],
        q: [0, 0, turn],
        Q: [0, 0, turn],
        e: [0, 0, -turn],
        E: [0, 0, -turn],
      };
      const m = map[e.key];
      if (!m) return;
      e.preventDefault();
      ref.current(...m);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [on, selected, clear]);
}

/** The panel: every movable piece's place and turn, and saving them. */
export function PlacementPanel({
  pieces,
  selected,
  dirty,
  topView,
  onSelect,
  onSet,
  onSave,
  onDiscard,
  onTopView,
  onClose,
}: {
  pieces: readonly PlacedFurniture[];
  selected: string | null;
  dirty: boolean;
  topView: boolean;
  onSelect: (id: string) => void;
  onSet: (id: string, v: { x?: number; z?: number; rot?: number }) => void;
  onSave: () => Promise<void>;
  onDiscard: () => void;
  onTopView: () => void;
  onClose: () => void;
}) {
  const [status, setStatus] = useState('');
  const list = useMemo(() => pieces.filter(movable), [pieces]);
  const num = (v: string) => (v.trim() === '' || Number.isNaN(Number(v)) ? undefined : Number(v));
  return (
    <div className="pointer-events-auto absolute left-3 top-16 z-20 w-72 rounded-xl bg-black/75 p-3 text-xs text-white shadow-xl backdrop-blur-md">
      <div className="mb-2 flex items-center justify-between">
        <span className="font-semibold">Расстановка мебели (dev)</span>
        <button type="button" onClick={onClose} className="rounded px-2 py-0.5 hover:bg-white/15">
          Закрыть
        </button>
      </div>
      <p className="mb-2 text-white/60">Клик по мебели: выбрать. Клик или протяжка по полу: поставить. Стрелки: сдвинуть (Shift: дальше). Q / E: повернуть (Shift: мельче). Esc: снять выбор.</p>
      <div className="mb-2 grid grid-cols-[1fr_3.2rem_3.2rem_3rem] gap-1 text-white/50">
        <span>предмет</span>
        <span>x</span>
        <span>z</span>
        <span>угол°</span>
      </div>
      {list.map((p) => (
        <div
          key={p.id}
          className={`mb-1 grid grid-cols-[1fr_3.2rem_3.2rem_3rem] items-center gap-1 rounded px-1 ${p.id === selected ? 'bg-amber-400/25' : ''}`}
        >
          <button type="button" onClick={() => onSelect(p.id)} className="truncate text-left hover:underline">
            {p.id}
          </button>
          {(['x', 'z'] as const).map((k) => (
            <input
              key={`${p.id}-${k}-${p[k].toFixed(2)}`}
              defaultValue={p[k].toFixed(2)}
              onBlur={(e) => {
                const v = num(e.target.value);
                if (v !== undefined) onSet(p.id, { [k]: v });
              }}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
              className="w-full rounded bg-white/10 px-1 py-0.5 tabular-nums"
            />
          ))}
          <input
            key={`${p.id}-rot-${deg(p.rot)}`}
            defaultValue={deg(p.rot)}
            onBlur={(e) => {
              const v = num(e.target.value);
              if (v !== undefined) onSet(p.id, { rot: rad(v) });
            }}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            className="w-full rounded bg-white/10 px-1 py-0.5 tabular-nums"
          />
        </div>
      ))}
      <div className="mt-3 flex flex-wrap gap-1.5">
        <button
          type="button"
          disabled={!dirty}
          onClick={async () => {
            setStatus('Сохраняю…');
            try {
              await onSave();
              setStatus('Сохранено: комната перезагрузится');
            } catch (err) {
              setStatus(`Не сохранилось: ${String(err)}`);
            }
          }}
          className="rounded bg-amber-400 px-2.5 py-1 font-semibold text-black disabled:opacity-40"
        >
          Сохранить
        </button>
        <button type="button" disabled={!dirty} onClick={onDiscard} className="rounded bg-white/15 px-2.5 py-1 disabled:opacity-40">
          Отменить правки
        </button>
        <button type="button" onClick={onTopView} className="rounded bg-white/15 px-2.5 py-1">
          {topView ? 'Вид игры' : 'Вид сверху'}
        </button>
        <button
          type="button"
          onClick={() => {
            const out = Object.fromEntries(list.map((p) => [p.id, { x: +p.x.toFixed(3), z: +p.z.toFixed(3), rot: +p.rot.toFixed(4) }]));
            void navigator.clipboard?.writeText(JSON.stringify({ pieces: out }, null, 2));
            setStatus('Скопировано');
          }}
          className="rounded bg-white/15 px-2.5 py-1"
        >
          Копировать JSON
        </button>
      </div>
      {status && <p className="mt-2 text-white/70">{status}</p>}
    </div>
  );
}

/** Save the places (all movable pieces, as they now stand) to placement.archicad.json through the dev server. */
export async function savePlacement(pieces: readonly PlacedFurniture[]) {
  const out = Object.fromEntries(pieces.filter(movable).map((p) => [p.id, { x: +p.x.toFixed(3), z: +p.z.toFixed(3), rot: +p.rot.toFixed(4) }]));
  const r = await fetch('/__dev/placement', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pieces: out }) });
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
}
