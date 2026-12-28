# La librería de Mel (`/libros/`)

La web es estática. Los EPUB y los datos de lectura viven en un repo privado y el navegador los pide a la API de GitHub.

## Configuración

1. Crea un repo **privado** llamado `libros-datos` y sube los EPUB a una carpeta `libros/`.
2. Crea un token en GitHub: *Settings > Developer settings > Fine-grained tokens*.
   - *Repository access*: solo `libros-datos`.
   - *Permissions > Contents*: *Read and write*. Ningún otro permiso.
   - Apunta la caducidad: al vencer hay que crear otro y actualizar el secret.
3. En `znatii.github.io`, *Settings > Secrets and variables > Actions*, añade estos secrets:
   - `LIBROS_TOKEN`: el token.
   - `LIBROS_PASSWORD`: la contraseña de Mel, de 5 palabras al azar o más.
   - Si el repo tiene otro nombre, añade también la variable `LIBROS_REPO` (`usuario/repo`).
4. Haz push o lanza *Deploy to GitHub Pages* a mano. Mel entra con el usuario `Mel`.

## Publicar libros nuevos

Al subir o fusionar cambios en `libros/` en la rama `main` de `libros-datos`, su workflow `publicar.yml` lanza solo el despliegue de esta web. Las reseñas y el progreso no lo lanzan. Necesita un token propio:

1. Crea otro token *fine-grained* con acceso solo a `znatii.github.io` y *Permissions > Actions*: *Read and write*.
2. En `libros-datos`, *Settings > Secrets and variables > Actions*, guárdalo como `DESPLIEGUE_TOKEN`.

No uses `LIBROS_TOKEN` para esto ni le des más permisos: ese token llega al navegador de Mel.

## En el Kobo (`/ebook/`)

Página mínima para el navegador del ebook: login y lista de EPUB. Usa el mismo usuario, contraseña y token que la librería.

- El primer login puede tardar unos minutos: el lector tiene que descifrar el token sin ayuda del navegador. Después queda recordado.
- La lista se lee del repo privado en cada visita, así que un libro nuevo aparece sin desplegar, aunque con el nombre del archivo en vez del título.
- El código está en `src/scripts/ebook/`. Se publica sin compilar: solo ES5.

## Seguridad

- El build cifra el token con la contraseña (PBKDF2 y AES-GCM) y publica solo el resultado cifrado.
- Ese texto cifrado es público y permite probar contraseñas sin límite. Toda la protección depende de que la contraseña sea larga y aleatoria.
- Quien la acierte puede leer, cambiar y borrar el repo de datos, y nada más.
- Para echar a alguien: revoca el token en GitHub, crea otro y cambia los dos secrets.
- Títulos, sinopsis y portadas son públicos. Los EPUB, las reseñas y el progreso no.

## Temas y ajustes

El botón *Personalizar* guarda los ajustes en el navegador (`libreria:ajustes`), no en el repo de datos: cada dispositivo tiene los suyos.

Para añadir un tema: un bloque `[data-tema='nombre']` con la paleta completa en `src/styles/libros.css` y una línea en `src/components/libros/Ajustes.astro`.

## Datos y rewind

Todo está en `datos/mel.json`, dentro del repo privado:

- `libros`, `apuntes`, `deseos` y `objetivos`: el estado actual.
- `eventos`: el historial, que solo crece. Cada entrada lleva `tipo`, `dia`, `hora` y, si procede, `libro`. Es la fuente para el rewind.

Los tipos de evento están en `src/scripts/libros/datos.ts`. Los libros se identifican por título y autor del EPUB: si cambias esos metadatos, el libro empieza un historial nuevo.

## En local

Clona `libros-datos` en la raíz del proyecto (está en `.gitignore`) y copia `.env.example` a `.env`. Las pruebas de la lógica se lanzan con `pnpm test`.
