import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { build as esbuild } from 'esbuild';

const rootDir = process.cwd();
const distAssetsDir = path.join(rootDir, 'dist', 'assets');
const publicOut = path.join(rootDir, 'public', 'pharma-dispen-system.txt');
const distOut = path.join(rootDir, 'dist', 'pharma-dispen-system.txt');

if (!fs.existsSync(distAssetsDir)) {
  throw new Error('dist/assets not found. Run "npm run build" first.');
}

const cssFiles = fs.readdirSync(distAssetsDir).filter((f) => f.endsWith('.css'));
if (cssFiles.length === 0) {
  throw new Error('No compiled CSS file found in dist/assets.');
}

const cssContent = cssFiles
  .map((file) => fs.readFileSync(path.join(distAssetsDir, file), 'utf8'))
  .join('\n')
  .replace(/<\/style/gi, '<\\/style');

const result = await esbuild({
  entryPoints: [path.join(rootDir, 'src', 'main.tsx')],
  bundle: true,
  minify: true,
  format: 'iife',
  jsx: 'automatic',
  loader: { '.css': 'empty' },
  define: {
    'process.env.NODE_ENV': '"production"',
  },
  write: false,
});

const jsContent = result.outputFiles[0].text.replace(/<\/script/gi, '<\\x2fscript');

// Validate compiled bundle syntax before embedding into HTML
new vm.Script(jsContent);

const baseHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');

const standaloneHtml = baseHtml
  .replace(/<script\s+type="module"\s+src="\/src\/main\.tsx"><\/script>\s*/i, () => '')
  .replace('</head>', () => `  <style>\n${cssContent}\n  </style>\n  </head>`)
  .replace('</body>', () => `  <script>\n${jsContent}\n  </script>\n  </body>`);

const doctypeCount = (standaloneHtml.match(/<!doctype html>/gi) || []).length;
const bodyCloseCount = (standaloneHtml.match(/<\/body>/gi) || []).length;
if (doctypeCount !== 1 || bodyCloseCount !== 1) {
  throw new Error(`Invalid standalone HTML structure (doctype=${doctypeCount}, bodyClose=${bodyCloseCount})`);
}

fs.mkdirSync(path.dirname(publicOut), { recursive: true });
fs.writeFileSync(publicOut, standaloneHtml, 'utf8');

if (fs.existsSync(path.join(rootDir, 'dist'))) {
  fs.writeFileSync(distOut, standaloneHtml, 'utf8');
}

const sizeKb = (Buffer.byteLength(standaloneHtml, 'utf8') / 1024).toFixed(1);
console.log(`Generated standalone HTML (${sizeKb} KB) -> public/pharma-dispen-system.txt`);
