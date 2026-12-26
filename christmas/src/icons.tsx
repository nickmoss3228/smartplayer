import type { ReactNode } from "react";
import type { ItemId } from "./words";

// One flat picture per garment. `c` is the garment's colour, ink the outline and details.
const INK = "#26345c";
const W = "#fffdf8";
const G = "#f2bd3f";
const pics: Record<ItemId, (c: string) => ReactNode> = {
  santaHat: (c) => <><path fill={c} d="M13 43C14 22 26 9 38 11c10 2 14 12 14 22l-6 1c-1-6-3-9-6-10 5 7 7 13 8 19z" /><rect x="8" y="41" width="45" height="12" rx="6" fill={W} /><circle cx="50" cy="37" r="6.5" fill={W} /></>,
  woollyHat: (c) => <><path fill={c} d="M12 43c0-17 8-27 20-27s20 10 20 27z" /><path fill="none" d="M24 20c-3 6-4 14-4 22M32 17v25M40 20c3 6 4 14 4 22" /><rect x="8" y="40" width="48" height="13" rx="6.5" fill={W} /><circle cx="32" cy="12" r="7" fill={W} /></>,
  topHat: (c) => <><path fill={c} d="M17 11h30l-2 36H19z" /><path fill="#dd2f3f" d="M18 36h28l-.6 9H18.6z" /><rect x="6" y="45" width="52" height="8" rx="4" fill={c} /></>,
  earmuffs: (c) => <><path fill="none" strokeWidth="5" d="M14 36C14 6 50 6 50 36" /><rect x="6" y="30" width="15" height="24" rx="7.5" fill={c} /><rect x="43" y="30" width="15" height="24" rx="7.5" fill={c} /></>,
  glasses: (c) => <g stroke={c} strokeWidth="5" fill="#dff0ff"><circle cx="18" cy="35" r="11" /><circle cx="46" cy="35" r="11" /><path fill="none" d="M29 33c2-2 4-2 6 0M7 32l-3-6M57 32l3-6" /></g>,
  scarf: (c) => <><path fill={c} d="M34 26l13 4-3 27H31z" /><path fill={c} d="M30 27L17 31l3 20h12z" /><rect x="11" y="12" width="42" height="17" rx="8.5" fill={c} /><path fill="none" d="M20 45h12M32 50h12" stroke={W} /></>,
  bowTie: (c) => <><path fill={c} d="M30 32L9 19c-3 8-3 18 0 26zM34 32l21-13c3 8 3 18 0 26z" /><rect x="26" y="25" width="12" height="14" rx="5" fill={c} /></>,
  sweater: (c) => <><path fill={c} d="M23 11h18l13 10 5 26-9 2-5-17v24H19V32l-5 17-9-2 5-26z" /><path fill="none" d="M24 11c2 6 14 6 16 0" /><path fill="none" stroke={W} strokeWidth="3.5" d="M20 36l4-4 4 4 4-4 4 4 4-4 4 4" /></>,
  jacket: (c) => <><path fill={c} d="M23 9h18l13 11 5 27-9 2-5-17v22H19V32l-5 17-9-2 5-27z" /><path fill="none" d="M20 34h24M20 44h24" opacity=".45" /><path fill="none" stroke={W} strokeWidth="4" d="M32 11v42" /><circle cx="32" cy="18" r="3" fill={G} /></>,
  coat: (c) => <><path fill={c} d="M24 8h16l12 9 6 26-8 2-5-14 4 26H15l4-26-5 14-8-2 6-26z" /><path fill={W} d="M22 8h20l-4 9H26z" /><rect x="13" y="52" width="38" height="7" rx="3.5" fill={W} /><path fill="none" d="M32 17v35" /><circle cx="37" cy="26" r="2.4" fill={G} /><circle cx="37" cy="35" r="2.4" fill={G} /><circle cx="37" cy="44" r="2.4" fill={G} /></>,
  belt: (c) => <><rect x="4" y="25" width="56" height="15" rx="4" fill={c} /><rect x="23" y="20" width="19" height="25" rx="4" fill="none" stroke={G} strokeWidth="5" /><path stroke={G} strokeWidth="4" d="M32 32.500h9" /></>,
  mittens: (c) => <><path fill={c} d="M16 44V24c0-15 22-15 22 0v3c3-6 11-5 11 1 0 7-6 10-11 16z" /><rect x="13" y="43" width="28" height="12" rx="6" fill={W} /></>,
  gloves: (c) => <><path fill={c} d="M16 46V18c0-5 6-5 6 0v-6c0-5 6-5 6 0v-1c0-5 6-5 6 0v5c0-5 6-5 6 0v15c4-6 11-5 10 0-1 6-7 9-10 15z" /><path fill="none" d="M22 18v10M28 14v14M34 16v12" /><rect x="14" y="45" width="28" height="10" rx="4" fill={c} /></>,
  trousers: (c) => <><path fill={c} d="M18 9h28l4 47H36l-4-29-4 29H14z" /><path fill="none" d="M17.500 17h29" /></>,
  shorts: (c) => <><path fill={c} d="M14 15h36l6 31H36l-4-14-4 14H8z" /><path fill="none" d="M13 23h38" /></>,
  skirt: (c) => <><path fill={c} d="M21 13h22l13 36c-8 6-40 6-48 0z" /><path fill="none" d="M21 20h22M27 21l-6 31M32 21v32M37 21l6 31" /></>,
  boots: (c) => <><path fill={c} d="M20 15h20v22c8 1 16 5 16 13H20z" /><rect x="18" y="49" width="40" height="7" rx="3" fill={INK} /><rect x="16" y="9" width="28" height="12" rx="6" fill={W} /></>,
  shoes: (c) => <><path fill={c} d="M8 25c6 4 12 3 16-3 6 9 15 12 26 14 6 1 8 5 8 11H8z" /><rect x="6" y="45" width="53" height="7" rx="3" fill={W} /><path stroke={W} strokeWidth="3" d="M27 32l5-5M33 36l5-5" /></>,
  socks: (c) => <><path fill={c} d="M21 12h20v23c0 3 14 7 14 14 0 5-4 7-9 7H33c-8 0-12-5-12-12z" /><path fill={W} d="M20 10h22v9H20z" /><path stroke={W} strokeWidth="3.500" d="M23 27h16M23 35h16" /></>,
};

export const Picture = ({ item, color }: { item: ItemId; color: string }) => (
  <svg viewBox="0 0 64 64" aria-hidden="true" stroke={INK} strokeWidth="2.500" strokeLinejoin="round" strokeLinecap="round">
    {pics[item](color)}
  </svg>
);
