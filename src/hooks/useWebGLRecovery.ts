// hooks/useWebGLRecovery.ts
//
// iOS Safari takes a page's WebGL context away when it is short of memory, in
// Low Power Mode, or after the app was in the background. The canvas then
// stops drawing and stays frozen on its last frame: the 3D house and the
// penguin looked hung. This remounts the <Canvas> (a fresh context) a moment
// after the loss. Pass `generation` as the Canvas's key and `onCreated` to it.
// A few recoveries at most, so a device that keeps losing contexts doesn't
// remount forever.

import { useCallback, useState } from 'react';
import type { WebGLRenderer } from 'three';

const MAX_RECOVERIES = 3;
const RECOVER_AFTER_MS = 300;

export function useWebGLRecovery() {
  const [generation, setGeneration] = useState(0);
  const onCreated = useCallback(
    ({ gl }: { gl: WebGLRenderer }) => {
      if (generation >= MAX_RECOVERIES) return;
      gl.domElement.addEventListener(
        'webglcontextlost',
        (e) => {
          e.preventDefault();
          window.setTimeout(() => setGeneration((g) => g + 1), RECOVER_AFTER_MS);
        },
        { once: true },
      );
    },
    [generation],
  );
  return { generation, onCreated };
}
