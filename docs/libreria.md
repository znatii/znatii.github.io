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

Después de subir un libro nuevo al repo privado hay que volver a lanzar el despliegue para que aparezca en el estante.

## Seguridad

- El build cifra el token con la contraseña (PBKDF2 y AES-GCM) y publica solo el resultado cifrado.
- Ese texto cifrado es público y permite probar contraseñas sin límite. Toda la protección depende de que la contraseña sea larga y aleatoria.
- Quien la acierte puede leer, cambiar y borrar el repo de datos, y nada más.
- Para echar a alguien: revoca el token en GitHub, crea otro y cambia los dos secrets.
- Títulos, sinopsis y portadas son públicos. Los EPUB, las reseñas y el progreso no.

## Datos y rewind

Todo está en `datos/mel.json`, dentro del repo privado:

- `libros`, `apuntes`, `deseos` y `objetivos`: el estado actual.
- `eventos`: el historial, que solo crece. Cada entrada lleva `tipo`, `dia`, `hora` y, si procede, `libro`. Es la fuente para el rewind.

Los tipos de evento están en `src/scripts/libros/datos.ts`. Los libros se identifican por título y autor del EPUB: si cambias esos metadatos, el libro empieza un historial nuevo.

## En local

Clona `libros-datos` en la raíz del proyecto (está en `.gitignore`) y copia `.env.example` a `.env`. Las pruebas de la lógica se lanzan con `pnpm test`.
