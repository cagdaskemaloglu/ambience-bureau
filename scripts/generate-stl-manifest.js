/**
 * Repodaki ESKİ STL kopyalarının (public/parts/stl/<klasör>/*.stl) listesini
 * src/lib/stlRepoManifest.json'a yazar. Canlı manifest
 * (https://www.ambiencebureau.com/parts/stl/manifest.json) artık
 * src/app/parts/stl/manifest.json/route.ts tarafından Sanity'den üretilir ve
 * bu listeyi yalnızca YEDEK olarak (Sanity'de olmayan anahtarlar için) ekler.
 * Yeni parça için STL'i buraya KOPYALAMAYIN — Sanity'ye yüklemek yeterli.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', 'public', 'parts', 'stl');
const out = path.join(__dirname, '..', 'src', 'lib', 'stlRepoManifest.json');
const folders = [];
const files = {};

for (const d of fs.readdirSync(root, { withFileTypes: true })) {
  if (!d.isDirectory()) continue;
  folders.push(d.name);
  for (const f of fs.readdirSync(path.join(root, d.name))) {
    if (f.endsWith('.stl')) {
      const key = f.slice(0, -4);
      if (files[key]) console.warn(`Uyarı: ${key} birden fazla klasörde var`);
      files[key] = `${d.name}/${f}`;
    }
  }
}

fs.writeFileSync(out, JSON.stringify({ folders, files }, null, 2) + '\n');
console.log(`stlRepoManifest.json: ${folders.length} klasör, ${Object.keys(files).length} dosya`);
