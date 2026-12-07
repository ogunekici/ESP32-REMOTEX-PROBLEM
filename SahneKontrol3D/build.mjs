// SahneKontrol 3D derleme betiği
// Tüm kaynakları (three.js dahil) tek bir, internetsiz çalışan HTML dosyasında birleştirir:
//   node build.mjs          -> SahneKontrol3D.html
//   node build.mjs --watch  -> değişiklikte yeniden derler
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(dir, 'SahneKontrol3D.html');

async function build() {
  const t0 = Date.now();
  const r = await esbuild.build({
    entryPoints: [path.join(dir, 'src/main.js')],
    bundle: true,
    format: 'iife',
    minify: !process.argv.includes('--dev'),
    sourcemap: process.argv.includes('--dev') ? 'inline' : false,
    write: false,
    target: 'es2020',
    charset: 'utf8',
    legalComments: 'eof',
    logLevel: 'warning',
  });
  const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  // Ortak stil + her modülün kendi stil dosyası (src/css/*.css, alfabetik)
  const cssDir = path.join(dir, 'src/css');
  const extra = fs.existsSync(cssDir) ? fs.readdirSync(cssDir).filter(f => f.endsWith('.css')).sort() : [];
  const css = [path.join(dir, 'src/style.css'), ...extra.map(f => path.join(cssDir, f))]
    .map(f => `/* ${path.basename(f)} */\n` + fs.readFileSync(f, 'utf8')).join('\n');
  let html = fs.readFileSync(path.join(dir, 'src/index.html'), 'utf8');
  if (!html.includes('/*__CSS__*/') || !html.includes('/*__JS__*/')) throw new Error('index.html şablon işaretleri eksik');
  html = html.replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => js);
  fs.writeFileSync(OUT, html);
  console.log(`Derlendi: ${path.basename(OUT)} (${(html.length / 1024).toFixed(0)} KB, ${Date.now() - t0} ms)`);
}

if (process.argv.includes('--watch')) {
  await build().catch(e => console.error(e.message));
  let timer = 0;
  fs.watch(path.join(dir, 'src'), { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(() => build().catch(e => console.error(e.message)), 150);
  });
  console.log('İzleniyor: src/');
} else {
  await build();
}
