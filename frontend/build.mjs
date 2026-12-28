// Compila el frontend de Wow One.
//
// Por defecto escribe directamente en la carpeta del portal (..), en las mismas
// rutas que el backend ya sirve, así que no hay que tocar ni una línea de Node:
//
//   /                -> public/index.html             (express.static)
//   /auth/login      -> public/auth/login/index.html  (express.static, antes que el router)
//   /auth/clave      -> public/auth/clave/index.html     (express.static, paso 2 del login)
//   /auth/recuperar  -> public/auth/recuperar/index.html (express.static)
//   /auth/register   -> views/registro.html           (sendFile)
//   /tienda          -> views/tienda.html             (sendFile)
//   /servicios       -> views/services.html           (sendFile)
//   /rankings        -> views/rankings.html           (sendFile)
//   /admin           -> views/admin.html              (sendFile)
//   /admin/solicitudes -> views/solicitudes.html      (sendFile)
//   /cambiar-clave   -> views/cambiar-clave.html      (sendFile)
//
// Uso:  npm run build          (escribe en ..)
//       npm run build:local    (escribe en ./dist para revisar antes)
//       npm run watch          (recompila al guardar)

import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const outFlag = args.indexOf('--out');
const outRoot = path.resolve(here, outFlag >= 0 ? args[outFlag + 1] : '..');
const watch = args.includes('--watch');

const assetsDir = path.join(outRoot, 'public', 'assets');

const pages = {
  landing: {
    out: 'public/index.html',
    title: 'Wow One · Servidor de Wrath of the Lich King 3.3.5a',
    description: 'Servidor de World of Warcraft: Wrath of the Lich King 3.3.5a. Crea tu cuenta y entra a Rasganorte.',
    preloadDisplay: true,
  },
  login: { out: 'public/auth/login/index.html', title: 'Iniciar sesión · Wow One', preloadDisplay: true },
  clave: { out: 'public/auth/clave/index.html', title: 'Tu contraseña · Wow One', preloadDisplay: true },
  recuperar: { out: 'public/auth/recuperar/index.html', title: 'Recuperar cuenta · Wow One', preloadDisplay: true },
  'cambiar-clave': { out: 'views/cambiar-clave.html', title: 'Crea tu contraseña · Wow One', preloadDisplay: true },
  register: { out: 'views/registro.html', title: 'Crear cuenta · Wow One', preloadDisplay: true },
  store: { out: 'views/tienda.html', title: 'Tienda · Wow One' },
  services: { out: 'views/services.html', title: 'Servicios · Wow One' },
  rankings: { out: 'views/rankings.html', title: 'PVP Rankings · Wow One' },
  admin: { out: 'views/admin.html', title: 'Administración · Wow One' },
  solicitudes: { out: 'views/solicitudes.html', title: 'Solicitudes · Wow One' },
};

const entryPoints = Object.fromEntries(
  Object.keys(pages).map((name) => [name, path.join(here, 'src/pages', name, 'main.tsx')]),
);
entryPoints.app = path.join(here, 'src/styles/app.css');

// Permite compilar con React instalado globalmente (entorno sin npm install).
const nodePaths = (process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean);

const options = {
  entryPoints,
  outdir: assetsDir,
  bundle: true,
  splitting: true,
  format: 'esm',
  target: ['es2022', 'chrome110', 'firefox115', 'safari16'],
  jsx: 'automatic',
  minify: !watch,
  sourcemap: watch ? 'inline' : false,
  entryNames: '[name]-[hash]',
  chunkNames: 'chunks/[name]-[hash]',
  assetNames: 'media/[name]-[hash]',
  publicPath: '/assets',
  metafile: true,
  legalComments: 'none',
  define: { 'process.env.NODE_ENV': JSON.stringify(watch ? 'development' : 'production') },
  external: ['/assets/fonts/*'],
  loader: { '.svg': 'file', '.png': 'file', '.jpg': 'file' },
  nodePaths,
  logLevel: 'info',
};

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, entry.name);
    const b = path.join(to, entry.name);
    if (entry.isDirectory()) copyDir(a, b);
    else fs.copyFileSync(a, b);
  }
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

function writeHtml(metafile) {
  const outputs = Object.entries(metafile.outputs);
  const find = (entryName) => {
    const src = path.relative(process.cwd(), entryPoints[entryName]).split(path.sep).join('/');
    return outputs.find(([, o]) => o.entryPoint && path.resolve(o.entryPoint) === path.resolve(src));
  };
  const toUrl = (file) => '/assets/' + path.relative(assetsDir, path.resolve(file)).split(path.sep).join('/');

  const appCss = outputs.find(([file, o]) => o.entryPoint && file.endsWith('.css') && /app-[^/]+\.css$/.test(file));
  if (!appCss) throw new Error('No se generó app.css');

  for (const [name, page] of Object.entries(pages)) {
    const hit = find(name);
    if (!hit) throw new Error('No se encontró la salida de ' + name);
    const [jsFile, info] = hit;
    const css = [toUrl(appCss[0])];
    if (info.cssBundle) css.push(toUrl(info.cssBundle));

    const preload = ['fira-400', 'fira-500']
      .concat(page.preloadDisplay ? ['cardo-700'] : [])
      .map((f) => `<link rel="preload" href="/assets/fonts/${f}.woff" as="font" type="font/woff" crossorigin>`)
      .join('\n    ');

    const html = `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <title>${escapeHtml(page.title)}</title>
    ${page.description ? `<meta name="description" content="${escapeHtml(page.description)}">` : ''}
    <meta name="theme-color" content="#0d1626">
    <meta name="color-scheme" content="dark">
    <link rel="icon" href="/favicon.ico">
    ${preload}
    ${css.map((href) => `<link rel="stylesheet" href="${href}">`).join('\n    ')}
    <script type="module" src="${toUrl(jsFile)}"></script>
  </head>
  <body>
    <div id="root"></div>
    <noscript><p class="noscript">Wow One necesita JavaScript activado para funcionar.</p></noscript>
  </body>
</html>
`;
    const target = path.join(outRoot, page.out);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, html);
  }
}

function finish(result) {
  copyDir(path.join(here, 'static', 'fonts'), path.join(assetsDir, 'fonts'));
  // Retratos de raza del ranking PVP, versión HD (assets se limpia en cada build, por eso se copian siempre)
  copyDir(path.join(here, 'static', 'race_icons_pro'), path.join(assetsDir, 'race_icons_pro'));
  // Iconos de las profesiones que se eligen en Servicios
  copyDir(path.join(here, 'static', 'profession_icons'), path.join(assetsDir, 'profession_icons'));
  // site.json se copia solo si no existe: así no pisamos tus cambios al recompilar.
  const siteTarget = path.join(outRoot, 'public', 'site.json');
  if (!fs.existsSync(siteTarget)) fs.copyFileSync(path.join(here, 'static', 'site.json'), siteTarget);
  writeHtml(result.metafile);
  console.log('Frontend listo en ' + outRoot);
}

if (fs.existsSync(assetsDir) && !watch) {
  // Limpia compilaciones anteriores (solo la carpeta assets, nada más).
  fs.rmSync(assetsDir, { recursive: true, force: true });
}

if (watch) {
  const ctx = await esbuild.context({
    ...options,
    plugins: [{ name: 'html', setup(b) { b.onEnd((r) => { if (!r.errors.length) finish(r); }); } }],
  });
  await ctx.watch();
} else {
  const result = await esbuild.build(options);
  finish(result);
}
