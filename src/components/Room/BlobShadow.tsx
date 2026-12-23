import * as THREE from 'three';

/**
 * The soft shade a piece of furniture leaves on the floor round its foot, so it stands there rather
 * than being pasted on: a painted patch (no light casts it, so it costs next to nothing and is there
 * by day too). Centred under the piece, in its own frame; `w` x `d` is the piece's footprint.
 */
let shade: THREE.CanvasTexture | null = null;
function shadeTexture() {
  if (shade) return shade;
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const img = g.createImageData(S, S);
  // a rounded square, solid to 60% of the way out and fading smoothly to nothing at its rim
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = Math.abs((x + 0.5) / S - 0.5) * 2;
      const v = Math.abs((y + 0.5) / S - 0.5) * 2;
      const r = Math.pow(u ** 4 + v ** 4, 0.25);
      const k = Math.min(1, Math.max(0, (1 - r) / 0.42));
      img.data.set([18, 9, 6, 255 * k * k * (3 - 2 * k)], (y * S + x) * 4);
    }
  }
  g.putImageData(img, 0, 0);
  shade = new THREE.CanvasTexture(c);
  shade.colorSpace = THREE.SRGBColorSpace;
  return shade;
}

export default function BlobShadow({ w, d, y = 0.005, x = 0, z = 0, opacity = 0.5 }: { w: number; d: number; y?: number; x?: number; z?: number; opacity?: number }) {
  return (
    <mesh position={[x, y, z]} rotation-x={-Math.PI / 2} renderOrder={-1} raycast={() => null}>
      <planeGeometry args={[w * 1.42, d * 1.42]} />
      <meshBasicMaterial map={shadeTexture()} transparent opacity={opacity} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}
