// Bundles everything (code, styles, typeface) into one self-contained HTML file.
import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('.', import.meta.url);
const read = (p, enc = 'utf8') => readFile(new URL(p, root), enc);

const face = async (style) => {
  const data = await read(`node_modules/@fontsource/im-fell-english/files/im-fell-english-latin-400-${style}.woff2`, 'base64');
  return `@font-face{font-family:'IM Fell English';font-style:${style};font-weight:400;font-display:block;src:url(data:font/woff2;base64,${data}) format('woff2')}`;
};

const js = await build({
  entryPoints: [fileURLToPath(new URL('src/main.js', root))],
  bundle: true,
  minify: !process.argv.includes('--debug'),
  format: 'iife',
  target: 'es2022',
  legalComments: 'inline',
  write: false,
});

const css = (await face('normal')) + (await face('italic')) + (await read('src/style.css'));
const html = (await read('src/index.html'))
  .replace('/*__CSS__*/', () => css)
  .replace('/*__JS__*/', () => js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'));

await mkdir(new URL('dist/', root), { recursive: true });
await writeFile(new URL('dist/index.html', root), html);
console.log(`dist/index.html  ${(html.length / 1024).toFixed(0)} KB`);
