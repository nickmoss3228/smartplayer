import * as THREE from "three";

export type Finish = "cloth" | "knit" | "ribs" | "leather" | "fur" | "metal" | "skin" | "snow" | "gloss" | "pyjama" | "stripe" | "glow" | "planks" | "tiles" | "checker";

function canvasTexture(size: number, draw: (c: CanvasRenderingContext2D) => void, rx: number, ry: number, color = false) {
  const el = document.createElement("canvas");
  el.width = el.height = size;
  draw(el.getContext("2d")!);
  const t = new THREE.CanvasTexture(el);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 4;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let maps: { knit: THREE.Texture; ribs: THREE.Texture; fur: THREE.Texture; pyjama: THREE.Texture; stripe: THREE.Texture; planks: THREE.Texture; tiles: THREE.Texture; checker: THREE.Texture } | null = null;
function textures() {
  return (maps ??= {
    // little V stitches
    knit: canvasTexture(64, (c) => {
      c.fillStyle = "#444";
      c.fillRect(0, 0, 64, 64);
      c.strokeStyle = "#fff";
      c.lineWidth = 13;
      c.lineCap = "round";
      for (const y of [-16, 16, 48]) {
        c.beginPath();
        c.moveTo(6, y);
        c.lineTo(32, y + 26);
        c.lineTo(58, y);
        c.stroke();
      }
    }, 34, 14),
    ribs: canvasTexture(32, (c) => {
      const g = c.createLinearGradient(0, 0, 32, 0);
      g.addColorStop(0, "#000");
      g.addColorStop(0.5, "#fff");
      g.addColorStop(1, "#000");
      c.fillStyle = g;
      c.fillRect(0, 0, 32, 32);
    }, 44, 1),
    fur: canvasTexture(128, (c) => {
      c.fillStyle = "#777";
      c.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 700; i++) {
        c.fillStyle = i % 2 ? "#fff6" : "#0004";
        // drawn again past each edge, so the repeats meet without a seam
        for (const dx of [-128, 0, 128])
          for (const dy of [-128, 0, 128]) {
            c.beginPath();
            c.arc(((i * 47.3) % 128) + dx, ((i * 83.7) % 128) + dy, 3 + (i % 4), 0, 7);
            c.fill();
          }
      }
    }, 5, 2),
    pyjama: canvasTexture(32, (c) => {
      c.fillStyle = "#fffaf0";
      c.fillRect(0, 0, 32, 32);
      c.fillStyle = "#dd4a56";
      c.fillRect(0, 0, 32, 13);
    }, 1, 9, true),
    stripe: canvasTexture(32, (c) => {
      c.fillStyle = "#fff";
      c.fillRect(0, 0, 32, 32);
      c.fillStyle = "#b5b5b5";
      c.fillRect(0, 0, 32, 14);
    }, 1, 4, true),
    planks: canvasTexture(256, (c) => {
      for (let i = 0; i < 4; i++) {
        c.fillStyle = ["#ffffff", "#f1ebe4", "#f8f4ee", "#ece4da"][i];
        c.fillRect(0, i * 64, 256, 64);
        c.fillStyle = "#cfc0b0";
        c.fillRect(0, i * 64, 256, 3);
        c.fillRect((i * 97) % 256, i * 64, 3, 64);
      }
    }, 2, 3, true),
    tiles: canvasTexture(128, (c) => {
      c.fillStyle = "#cfdde4";
      c.fillRect(0, 0, 128, 128);
      c.fillStyle = "#ffffff";
      c.fillRect(4, 4, 120, 120);
    }, 8, 8, true),
    checker: canvasTexture(128, (c) => {
      c.fillStyle = "#ffffff";
      c.fillRect(0, 0, 128, 128);
      c.fillStyle = "#d9e6cf";
      c.fillRect(0, 0, 64, 64);
      c.fillRect(64, 64, 64, 64);
    }, 4, 4, true),
  });
}

const cache = new Map<string, THREE.MeshStandardMaterial>();

export function mat(color: string, finish: Finish = "cloth") {
  const key = `${finish}${color}`;
  let m = cache.get(key);
  if (m) return m;
  m = new THREE.MeshStandardMaterial({ color, roughness: 0.82, side: THREE.DoubleSide });
  const t = textures();
  if (finish === "knit") Object.assign(m, { bumpMap: t.knit, bumpScale: 2.2, roughness: 0.95 });
  if (finish === "ribs") Object.assign(m, { bumpMap: t.ribs, bumpScale: 2.5, roughness: 0.95 });
  if (finish === "fur") Object.assign(m, { bumpMap: t.fur, bumpScale: 3, roughness: 1 });
  if (finish === "leather") m.roughness = 0.42;
  if (finish === "metal") Object.assign(m, { roughness: 0.32, metalness: 0.25 });
  if (finish === "gloss") m.roughness = 0.15;
  if (finish === "skin") m.roughness = 0.68;
  if (finish === "snow") Object.assign(m, { roughness: 0.95, bumpMap: t.fur, bumpScale: 0.7 });
  if (finish === "glow") Object.assign(m, { emissive: new THREE.Color(color), color: new THREE.Color("#000000"), roughness: 1, fog: false });
  if (finish === "pyjama") m.map = t.pyjama;
  if (finish === "stripe") m.map = t.stripe;
  if (finish === "planks" || finish === "tiles" || finish === "checker") m.map = t[finish];
  cache.set(key, m);
  return m;
}
