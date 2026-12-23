// Shrinks the raw Blender exports into what the game downloads.
//   node tools/pack-models.mjs            (tools/blender/out -> public/models)
// Positions, normals and weights are quantised (no decoder needed at run
// time) and vertex colours become 8-bit. Colours are stored as square roots
// so dark tones keep their precision; src/engine/models.ts squares them back.
// The alpha channel holds the ink-outline thickness for that vertex.
import fs from 'fs';
import path from 'path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, quantize, resample, weld } from '@gltf-transform/functions';

const root = path.resolve(import.meta.dirname, '..');
const src = path.join(root, 'tools/blender/out');
const dst = path.join(root, 'public/models');
const only = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

for (const file of fs.readdirSync(src).filter((f) => f.endsWith('.glb') && (!only.length || only.includes(f)))) {
  const doc = await io.read(path.join(src, file));
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const color = prim.getAttribute('COLOR_0');
      if (!color) continue;
      const n = color.getCount();
      const out = new Uint8Array(n * 4);
      const el = [];
      for (let i = 0; i < n; i++) {
        color.getElement(i, el);
        for (let k = 0; k < 3; k++) out[i * 4 + k] = Math.round(Math.sqrt(Math.min(1, Math.max(0, el[k]))) * 255);
        out[i * 4 + 3] = el.length > 3 ? Math.round(el[3] * 255) : 255;
      }
      prim.setAttribute('COLOR_0', doc.createAccessor().setType('VEC4').setNormalized(true).setArray(out));
    }
  }
  await doc.transform(dedup(), weld(), resample(), prune({ keepLeaves: true }), quantize({ quantizePosition: 14, quantizeNormal: 10 }));
  await io.write(path.join(dst, file), doc);
  const kb = (p) => Math.round(fs.statSync(p).size / 1024);
  console.log(`${file}: ${kb(path.join(src, file))} KB -> ${kb(path.join(dst, file))} KB`);
}
