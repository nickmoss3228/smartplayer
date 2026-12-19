import { useRef, useState } from 'react';
import Mascot from '../components/Mascot/Mascot';
import { ACTIONS, EXPRESSIONS, ONE_SHOT, type MascotAction, type MascotExpression } from '../components/Mascot/mascotClips';
import { DEFAULT_PENGUIN_LOOK, WARDROBE_ITEMS, WARDROBE_SLOTS, type PenguinLook } from '../config/wardrobeCatalog';

/**
 * Dev-only playground for the penguin mascot (route /mascot-preview, not in
 * production builds): try every expression and action before placing it.
 */
export default function MascotPreview() {
  // turning him round: a slider, quick views, or drag across him
  const [turn, setTurn] = useState(0);
  const drag = useRef<{ x: number; turn: number } | null>(null);
  const [expression, setExpression] = useState<MascotExpression>('neutral');
  const [action, setAction] = useState<MascotAction>('idle');
  const [replay, setReplay] = useState(0);
  const [log, setLog] = useState<string[]>([]);
  // the wardrobe (switched off in the app, WARDROBE_ON): dress him in anything from the catalog
  const [look, setLook] = useState<PenguinLook>({ ...DEFAULT_PENGUIN_LOOK });

  const pickAction = (a: MascotAction) => {
    if (a === action) setReplay((r) => r + 1);
    setAction(a);
  };

  const chip = (on: boolean) =>
    `rounded-full border px-3 py-1 text-sm transition-colors ${
      on ? 'border-[#2B3A86] bg-[#2B3A86] text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-[#2B3A86]'
    }`;

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#eaf1f8] to-white px-6 py-8 text-slate-800">
      <h1 className="mb-6 text-2xl font-semibold">Mascot preview</h1>
      <div className="flex flex-wrap items-start gap-10">
        <div className="flex flex-col gap-3">
          <div
            className="flex cursor-grab flex-wrap gap-4 active:cursor-grabbing"
            style={{ touchAction: 'pan-y' }}
            onPointerDown={(e) => {
              drag.current = { x: e.clientX, turn };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (drag.current) setTurn(drag.current.turn + (e.clientX - drag.current.x) * 0.012);
            }}
            onPointerUp={() => {
              drag.current = null;
            }}
          >
            <Mascot
              className="w-[360px] max-w-full"
              expression={expression}
              action={action}
              replay={replay}
              turn={turn}
              look={look}
              label="malako penguin"
              onActionEnd={(a) => setLog((l) => [`${a} finished`, ...l].slice(0, 5))}
            />
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="font-medium uppercase tracking-wide text-slate-500">Turn</span>
            <input
              type="range"
              min={-180}
              max={180}
              value={Math.round((((turn * 180) / Math.PI + 540) % 360) - 180)}
              onChange={(e) => setTurn((Number(e.target.value) * Math.PI) / 180)}
              className="w-56"
            />
            {(
              [
                ['Front', 0],
                ['Side', Math.PI / 2],
                ['Back', Math.PI],
                ['Other side', -Math.PI / 2],
              ] as const
            ).map(([n, a]) => (
              <button key={n} type="button" className={chip(false)} onClick={() => setTurn(a)}>
                {n}
              </button>
            ))}
            <span className="text-slate-400">or drag across him</span>
          </div>
        </div>
        <div className="flex max-w-md flex-col gap-6">
          <section>
            <h2 className="mb-2 text-sm font-medium uppercase tracking-wide text-slate-500">Wardrobe</h2>
            <div className="flex flex-col gap-3">
              {WARDROBE_SLOTS.map((slot) => {
                const items = WARDROBE_ITEMS.filter((i) => i.slot === slot);
                const on = look[slot];
                return (
                  <div key={slot} className="flex flex-wrap items-center gap-2">
                    <span className="w-14 text-xs uppercase tracking-wide text-slate-400">{slot}</span>
                    {slot !== 'color' && (
                      <button type="button" className={chip(on === null)} onClick={() => setLook((l) => ({ ...l, [slot]: null }))}>
                        none
                      </button>
                    )}
                    {items.map((i) => (
                      <button key={i.id} type="button" className={chip(on === i.id)} onClick={() => setLook((l) => ({ ...l, [slot]: i.id }))}>
                        {i.hex && <span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: i.hex }} />}
                        {i.id}
                      </button>
                    ))}
                  </div>
                );
              })}
              <div>
                <button type="button" className={chip(false)} onClick={() => setLook({ ...DEFAULT_PENGUIN_LOOK })}>
                  Take everything off
                </button>
              </div>
            </div>
          </section>
          <section>
            <h2 className="mb-2 text-sm font-medium uppercase tracking-wide text-slate-500">Expression</h2>
            <div className="flex flex-wrap gap-2">
              {EXPRESSIONS.map((e) => (
                <button key={e} type="button" className={chip(e === expression)} onClick={() => setExpression(e)}>
                  {e}
                </button>
              ))}
            </div>
          </section>
          <section>
            <h2 className="mb-2 text-sm font-medium uppercase tracking-wide text-slate-500">Action</h2>
            <div className="flex flex-wrap gap-2">
              {ACTIONS.map((a) => (
                <button key={a} type="button" className={chip(a === action)} onClick={() => pickAction(a)}>
                  {a}
                  {ONE_SHOT.has(a) ? ' (once)' : ''}
                </button>
              ))}
            </div>
          </section>
          <section className="text-sm text-slate-500">
            {log.length ? log.map((l, i) => <div key={i}>{l}</div>) : 'One-shot actions report here when they end.'}
          </section>
          <section>
            <h2 className="mb-2 text-sm font-medium uppercase tracking-wide text-slate-500">Small sizes</h2>
            <div className="flex items-end gap-4">
              <Mascot className="w-[140px]" expression={expression} action={action} replay={replay} />
              <Mascot className="w-[72px]" expression={expression} action={action} replay={replay} />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
