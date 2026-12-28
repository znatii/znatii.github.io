import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { cifrar, type Credenciales, type Sobre } from '../libros/cifrado'

type Descifrar = (sobre: Sobre, usuario: string, contrasena: string, avance: () => void, fin: (c?: Credenciales) => void) => void

// El archivo se incrusta en la página sin compilar, así que se prueba igual: como texto
const codigo = readFileSync(new URL('./descifrar.js', import.meta.url), 'utf8')
const descifrarSobre = new Function(`${codigo}; return descifrarSobre`)() as Descifrar
const abrir = (sobre: Sobre, usuario: string, contrasena: string) =>
  new Promise<Credenciales | undefined>((fin) => descifrarSobre(sobre, usuario, contrasena, () => {}, fin))

const credenciales = { token: `github_pat_${'x'.repeat(82)}`, repo: 'znatii/libros-datos' }

test('el Kobo abre el mismo sobre que la librería', async () => {
  const contrasena = 'cañón lámpara río búho nieve'
  const sobre = await cifrar('Mel', contrasena, credenciales)
  assert.deepEqual(await abrir(sobre, ' mel ', contrasena), credenciales)
  assert.equal(await abrir(sobre, 'Mel', `${contrasena}x`), undefined)
})

test('el Kobo admite contraseñas de más de 64 bytes', async () => {
  const contrasena = 'palabra '.repeat(12)
  assert.deepEqual(await abrir(await cifrar('Mel', contrasena, credenciales), 'Mel', contrasena), credenciales)
})
