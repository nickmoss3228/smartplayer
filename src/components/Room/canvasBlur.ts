/**
 * Softens what is drawn on a canvas, by a blur of `radius` pixels (as CSS `blur()` counts it).
 *
 * Not the canvas's own `filter = 'blur(..)'`: Safari has none, so on every iPhone it did nothing
 * and the flames and the window's light came out with hard edges. Three passes of a box blur come
 * very close to the real thing, and look the same everywhere.
 */
export function blurCanvas(c: HTMLCanvasElement, radius: number) {
  const g = c.getContext('2d');
  if (!g || radius <= 0) return;
  const { width: w, height: h } = c;
  const img = g.getImageData(0, 0, w, h);
  const n = w * h;
  // premultiplied, so clear pixels don't darken the edges of coloured ones
  let a = new Float32Array(n * 4);
  let b = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const k = img.data[i * 4 + 3] / 255;
    for (let q = 0; q < 3; q++) a[i * 4 + q] = img.data[i * 4 + q] * k;
    a[i * 4 + 3] = k;
  }
  // three box passes of this half width have the spread of a gaussian of `radius`
  const r = Math.max(1, Math.round((Math.sqrt(4 * radius * radius + 1) - 1) / 2));
  const pass = (from: Float32Array, to: Float32Array, len: number, lines: number, step: number, line: number) => {
    const size = 2 * r + 1;
    for (let l = 0; l < lines; l++) {
      for (let q = 0; q < 4; q++) {
        const at = (i: number) => (i < 0 || i >= len ? 0 : from[(l * line + i * step) * 4 + q]);
        let sum = 0;
        for (let i = -r; i <= r; i++) sum += at(i);
        for (let i = 0; i < len; i++) {
          to[(l * line + i * step) * 4 + q] = sum / size;
          sum += at(i + r + 1) - at(i - r);
        }
      }
    }
  };
  for (let k = 0; k < 3; k++) {
    pass(a, b, w, h, 1, w);
    [a, b] = [b, a];
    pass(a, b, h, w, w, 1);
    [a, b] = [b, a];
  }
  for (let i = 0; i < n; i++) {
    const k = a[i * 4 + 3];
    for (let q = 0; q < 3; q++) img.data[i * 4 + q] = k > 1e-4 ? a[i * 4 + q] / k : 0;
    img.data[i * 4 + 3] = k * 255;
  }
  g.putImageData(img, 0, 0);
}
