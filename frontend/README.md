# Frontend de Wow One

React 19 + TypeScript, compilado con esbuild. No toca el backend: compila páginas que el portal ya sirve en las mismas rutas.

| Dirección        | Archivo que genera              |
|------------------|---------------------------------|
| `/`              | `public/index.html`             |
| `/auth/login`    | `public/auth/login/index.html`  |
| `/auth/clave`    | `public/auth/clave/index.html`  |
| `/auth/recuperar` | `public/auth/recuperar/index.html` |
| `/auth/register` | `views/registro.html`           |
| `/tienda`        | `views/tienda.html`             |
| `/servicios`     | `views/services.html`           |
| `/admin`         | `views/admin.html`              |
| `/admin/solicitudes` | `views/solicitudes.html`    |
| `/cambiar-clave` | `views/cambiar-clave.html`      |

Los scripts, estilos y fuentes van en `public/assets/`.

## Cambiar textos sin compilar

`public/site.json` guarda el enlace de descarga del cliente y el Discord. Edítalo y recarga la página.

El realmlist no va aquí: el login y la portada muestran `address` de la tabla `realmlist` (`id = 1`) de la base de datos auth.

```json
{ "nombre": "Wow One", "descargaCliente": "", "discord": "" }
```

## Compilar después de cambiar el código

```bash
cd frontend
npm install        # solo la primera vez
npm run build      # escribe en ../views y ../public
```

- `npm run build:local` escribe en `frontend/dist` para revisar antes.
- `npm run watch` recompila cada vez que guardas.
- `npm run typecheck` revisa los tipos.

## Estructura

```
src/
  styles/app.css      sistema de diseño: colores, tipografía, componentes
  lib/api.ts          cada endpoint del backend, en un solo lugar
  lib/wow.ts          razas, clases y colores del juego
  ui/                 componentes base (diálogos, avisos, valoración…)
  shell/              cabecera, sesión y "Mi cuenta"
  public/             piezas de las páginas públicas
  pages/<página>/     una carpeta por página
static/fonts/         Cardo y Fira Sans (licencia OFL), servidas desde tu propio dominio
```
