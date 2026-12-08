import { useState } from 'react';
import Mascot from '../components/Mascot/Mascot';
import { ACTIONS, EXPRESSIONS, ONE_SHOT, type MascotAction, type MascotExpression } from '../components/Mascot/mascotClips';

/**
 * Dev-only playground for the penguin mascot (route /mascot-preview, not in
 * production builds): try every expression and action before placing it.
 */
export default function MascotPreview() {
  const [expression, setExpression] = useState<MascotExpression>('neutral');
  const [action, setAction] = useState<MascotAction>('idle');
  const [replay, setReplay] = useState(0);
  const [log, setLog] = useState<string[]>([]);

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
        <Mascot
          className="w-[360px] max-w-full"
          expression={expression}
          action={action}
          replay={replay}
          label="malako penguin"
          onActionEnd={(a) => setLog((l) => [`${a} finished`, ...l].slice(0, 5))}
        />
        <div className="flex max-w-md flex-col gap-6">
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
