// IFC -> GLB for the penguin house. web-ifc tessellates every product (its output is in metres,
// Y up); each product becomes one named node; materials are shared by colour.
import fs from 'node:fs';
import * as WebIFC from 'web-ifc';
import { Document, NodeIO } from '@gltf-transform/core';

const [, , src, dst] = process.argv;
const api = new WebIFC.IfcAPI();
await api.Init();
const model = api.OpenModel(new Uint8Array(fs.readFileSync(src)), { COORDINATE_TO_ORIGIN: false });

const doc = new Document();
const buffer = doc.createBuffer();
const scene = doc.createScene('house');
const mats = new Map();
// this house's ArchiCAD surface styles, by their colour (IfcSurfaceStyleRendering), so the
// materials carry names the app can map to textures (surfaces.config.ts HOUSE_MATERIALS)
const STYLE = {
  '0.800,0.745,0.675': 'oak',            // Дерево - Дуб светлый
  '0.855,0.792,0.678': 'pine',           // Дерево - Сосна продольная (горизонтальная / вертикальная)
  '0.659,0.659,0.659': 'paint_lightgrey',// Краска - Светло-серая
  '1.000,1.000,1.000': 'paint_white',    // Краска - Белила титановые
  '0.710,0.714,0.757': 'steel',          // Металл - Сталь нержавеющая
  '0.106,0.106,0.106': 'marble_black',   // Камень - Мрамор черный
  '0.969,0.969,0.969': 'marble_white',   // Камень - Мрамор каррарский белый
  '0.296,0.307,0.332': 'iron',           // Металл - Железо
  '0.941,0.969,0.953': 'glass',          // Стекло - Прозрачное бесцветное
  '0.573,0.055,0.184': 'paint_burgundy', // Краска - Бордовая
  '0.749,0.749,0.749': 'chrome',         // Металл - Хром 01
  '0.357,0.357,0.357': 'paint_darkgrey', // Краска - Темно-серая
};
/** What each element is, for the app (node names): by IFC type and the library part's name. */
const roleOf = (type, name, n, box) => {
  if (type === 'ifcslab') return 'floor';
  if (type === 'ifcroof') return 'roof';
  if (type === 'ifcwall') return `wall_${n}`;
  if (type === 'ifcdoor') return `door_${n}`;
  if (type === 'ifcwindow') return box && box[0] > 2.5 ? 'window_big' : `window_${n}`;
  if (/Кресло/.test(name)) return 'armchair';
  if (/Диван/.test(name)) return 'sofa';
  if (/Холодильник/.test(name)) return 'fridge';
  if (/Камин/.test(name)) return 'fireplace';
  return `${type}_${n}`;
};
const usedBy = new Map();
const matFor = (c, who) => {
  const key = [c.x, c.y, c.z, c.w].map((v) => v.toFixed(3)).join(',');
  if (!mats.has(key)) {
    const style = STYLE[[c.x, c.y, c.z].map((v) => v.toFixed(3)).join(',')] ?? `ifc_${mats.size}`;
    const m = doc.createMaterial(c.w < 0.99 && style !== 'glass' ? `${style}_clear` : style).setBaseColorFactor([c.x, c.y, c.z, c.w]).setRoughnessFactor(0.8).setMetallicFactor(0);
    if (c.w < 0.99) m.setAlphaMode('BLEND').setDoubleSided(true);
    mats.set(key, m);
  }
  usedBy.set(key, new Set([...(usedBy.get(key) ?? []), who]));
  return mats.get(key);
};
const typeName = (id) => api.GetNameFromTypeCode(api.GetLineType(model, id));
// the library part's name ("Кресло 05 27") says more than the tag ("ОБ-0004"): it is the type's
const typeOfObject = new Map();
const rels = api.GetLineIDsWithType(model, WebIFC.IFCRELDEFINESBYTYPE);
for (let i = 0; i < rels.size(); i++) {
  const rel = api.GetLine(model, rels.get(i));
  const typeName = api.GetLine(model, rel.RelatingType.value)?.Name?.value;
  for (const o of rel.RelatedObjects) if (typeName) typeOfObject.set(o.value, typeName);
}
const nameOf = (id) => {
  const line = api.GetLine(model, id);
  const t = typeOfObject.get(id);
  return t && !/^(WINDOW|DOOR)$/i.test(t) ? t : line?.Name?.value || '';
};
const counts = {};
const report = [];
let tris = 0;
const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];

api.StreamAllMeshes(model, (mesh) => {
  const id = mesh.expressID;
  const type = typeName(id).replace(/^IFC/, '').toLowerCase();
  counts[type] = (counts[type] ?? 0) + 1;
  const name = `${type}_${counts[type]}${nameOf(id) ? `__${nameOf(id)}` : ''}`.replace(/[^\p{L}\p{N}_]+/gu, '_');
  const node = doc.createNode(name).setExtras({ ifcType: type, ifcId: id, ifcName: nameOf(id) });
  scene.addChild(node);
  const geoms = mesh.geometries;
  let faces = 0;
  const blo = [Infinity, Infinity, Infinity], bhi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < geoms.size(); i++) {
    const pg = geoms.get(i);
    const g = api.GetGeometry(model, pg.geometryExpressID);
    const v = api.GetVertexArray(g.GetVertexData(), g.GetVertexDataSize());
    const idx = api.GetIndexArray(g.GetIndexData(), g.GetIndexDataSize());
    const m = pg.flatTransformation; // column-major 4x4, already in metres and Y up
    const n = v.length / 6;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) {
      const x = v[k * 6], y = v[k * 6 + 1], z = v[k * 6 + 2];
      const nx = v[k * 6 + 3], ny = v[k * 6 + 4], nz = v[k * 6 + 5];
      const px = m[0] * x + m[4] * y + m[8] * z + m[12];
      const py = m[1] * x + m[5] * y + m[9] * z + m[13];
      const pz = m[2] * x + m[6] * y + m[10] * z + m[14];
      pos.set([px, py, pz], k * 3);
      let ax = m[0] * nx + m[4] * ny + m[8] * nz, ay = m[1] * nx + m[5] * ny + m[9] * nz, az = m[2] * nx + m[6] * ny + m[10] * nz;
      const l = Math.hypot(ax, ay, az) || 1;
      nor.set([ax / l, ay / l, az / l], k * 3);
      [px, py, pz].forEach((c, j) => { lo[j] = Math.min(lo[j], c); hi[j] = Math.max(hi[j], c); blo[j] = Math.min(blo[j], c); bhi[j] = Math.max(bhi[j], c); });
    }
    const prim = doc.createPrimitive()
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(pos).setBuffer(buffer))
      .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(nor).setBuffer(buffer))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(idx)).setBuffer(buffer))
      .setMaterial(matFor(pg.color, name.split('__')[0]));
    faces += idx.length / 3;
    const meshDoc = doc.createMesh(`${name}_${i}`).addPrimitive(prim);
    node.addChild(doc.createNode(`${name}_part${i}`).setMesh(meshDoc));
    g.delete();
  }
  tris += faces;
  const role = roleOf(type, nameOf(id), counts[type], [bhi[0] - blo[0], bhi[1] - blo[1], bhi[2] - blo[2]]);
  node.setName(role);
  node.listChildren().forEach((c, i) => c.setName(`${role}_part${i}`));
  report.push(`${node.getName()} (${name}): ${geoms.size()} part(s), ${faces} tris, x ${blo[0].toFixed(2)}..${bhi[0].toFixed(2)} y ${blo[1].toFixed(2)}..${bhi[1].toFixed(2)} z ${blo[2].toFixed(2)}..${bhi[2].toFixed(2)}`);
});

await new NodeIO().write(dst, doc);
console.log(report.join('\n'));
console.log('types', JSON.stringify(counts), 'triangles', tris, 'materials', mats.size);
console.log('bounds min', lo.map((x) => x.toFixed(2)).join(' '), 'max', hi.map((x) => x.toFixed(2)).join(' '));
for (const [k, w] of usedBy) console.log('colour', k, '->', [...w].join(' '));
api.CloseModel(model);
