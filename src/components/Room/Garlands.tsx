import { useMemo } from 'react';
import * as THREE from 'three';
import FairyLights, { hangString, WARM_MULTI, WARM_WHITE } from './FairyLights';
import { BACK_Z, CEILING, CORNER, FIREPLACE, LEFT_ANGLE, onLeftWall, RIGHT_X, WINDOW } from './cabinLayout';

/**
 * The room's string lights: swags along the top of the back wall, a string
 * along the mantel's edge, and a ring of bulbs round the window's arch.
 */

/** A point in the fireplace's own frame (x along the wall toward the corner, z out of it), in the room. */
function fromFireplace(x: number, y: number, z: number) {
  const at = onLeftWall(FIREPLACE.s, 0);
  const c = Math.cos(LEFT_ANGLE);
  const s = Math.sin(LEFT_ANGLE);
  return new THREE.Vector3(at.x + x * c + z * s, y, at.z - x * s + z * c);
}

/** `mantel`: there is a fireplace to hang the middle string on. */
export default function Garlands({ still, mantel = true }: { still?: boolean; mantel?: boolean }) {
  const strings = useMemo(() => {
    // back wall: hung from the top plate, swagging between nails
    const y = CEILING - 0.16;
    const z = BACK_Z + 0.11;
    const nails = [CORNER.x + 0.55, 0.95, 1.55, 2.25, RIGHT_X - 0.1].map((x) => new THREE.Vector3(x, y, z));
    const back = hangString(nails, 0.11, 0.13);

    // the mantel: along its front edge, two shallow swags
    const { mantel } = FIREPLACE;
    const my = mantel.y - mantel.h / 2 - 0.01;
    const mz = mantel.d + 0.012;
    const mantelPts = hangString([fromFireplace(-0.86, my, mz), fromFireplace(0, my, mz), fromFireplace(0.86, my, mz)], 0.1, 0.09);

    // the window: up one side, round the arch, down the other
    const R = WINDOW.w / 2 + WINDOW.frame + 0.035;
    const wz = BACK_Z + 0.095;
    const ring: THREE.Vector3[] = [];
    const sideStep = 0.11;
    for (let yy = WINDOW.sill + 0.05; yy < WINDOW.spring; yy += sideStep) ring.push(new THREE.Vector3(WINDOW.x - R, yy, wz));
    const arcN = Math.round((Math.PI * R) / sideStep);
    for (let k = 0; k <= arcN; k++) {
      const a = Math.PI - (k / arcN) * Math.PI;
      ring.push(new THREE.Vector3(WINDOW.x + Math.cos(a) * R, WINDOW.spring + Math.sin(a) * (WINDOW.rise + WINDOW.frame + 0.035), wz));
    }
    for (let yy = WINDOW.spring - sideStep; yy > WINDOW.sill + 0.04; yy -= sideStep) ring.push(new THREE.Vector3(WINDOW.x + R, yy, wz));

    return { back, mantelPts, ring };
  }, []);

  return (
    <>
      <FairyLights points={strings.back} palette={WARM_MULTI} pattern="twinkle" wire bulb={0.011} halo={0.1} seed={3} still={still} />
      {mantel && <FairyLights points={strings.mantelPts} palette={WARM_WHITE} pattern="twinkle" wire bulb={0.01} halo={0.09} seed={11} still={still} />}
      <FairyLights points={strings.ring} palette={WARM_MULTI} pattern="chase" wire bulb={0.011} halo={0.1} seed={21} still={still} />
    </>
  );
}
