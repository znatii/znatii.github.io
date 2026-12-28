import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cifrar, descifrar } from './cifrado'
import {
  anadirApunte,
  borrar,
  coincide,
  datosVacios,
  editarLibro,
  fijarObjetivo,
  fusionar,
  racha,
  resumenAnual,
  sugerir,
  type LibroCatalogo,
} from './datos'

const libro = (slug: string, extra: Partial<LibroCatalogo> = {}): LibroCatalogo => ({
  slug,
  file: `${slug}.epub`,
  title: slug,
  genres: [],
  pages: 300,
  size: 1,
  cover: false,
  tono: 0,
  ...extra,
})
const dune = libro('dune', { author: 'Frank Herbert', genres: ['ciencia ficción'] })
const dia = (texto: string) => new Date(`${texto}T20:00:00`)
const tipos = (datos: ReturnType<typeof datosVacios>) => Object.values(datos.eventos).map((e) => e.tipo)

test('marcar página empieza el libro y llegar al final lo termina', () => {
  const datos = datosVacios()
  assert.equal(editarLibro(datos, dune, { pagina: 40 }, dia('2027-01-02')).estado, 'leyendo')
  const r = editarLibro(datos, dune, { pagina: 999 }, dia('2027-01-05'))
  assert.equal(r.estado, 'terminado')
  assert.equal(r.pagina, 300)
  assert.equal(r.empezado, '2027-01-02')
  assert.deepEqual(r.terminados, ['2027-01-05'])
  assert.deepEqual(tipos(datos), ['estado', 'progreso', 'estado', 'progreso', 'terminado'])
})

test('una página vacía no rompe el registro', () => {
  const r = editarLibro(datosVacios(), dune, { pagina: NaN, paginas: NaN })
  assert.equal(r.pagina, 0)
  assert.equal(r.paginas, 300)
})

test('desmarcar el mismo día corrige; más tarde es una relectura', () => {
  const datos = datosVacios()
  editarLibro(datos, dune, { estado: 'terminado' }, dia('2027-02-01'))
  assert.deepEqual(editarLibro(datos, dune, { estado: 'leyendo' }, dia('2027-02-01')).terminados, [])
  editarLibro(datos, dune, { estado: 'terminado' }, dia('2027-02-02'))
  const r = editarLibro(datos, dune, { estado: 'leyendo' }, dia('2027-06-01'))
  assert.equal(r.pagina, 0)
  assert.equal(r.empezado, '2027-06-01')
  assert.deepEqual(r.terminados, ['2027-02-02'])
})

test('el resumen anual separa años y descuenta correcciones', () => {
  const datos = datosVacios()
  editarLibro(datos, dune, { pagina: 100 }, dia('2026-12-31'))
  editarLibro(datos, dune, { pagina: 250 }, dia('2027-01-01'))
  editarLibro(datos, dune, { pagina: 200 }, dia('2027-01-01'))
  editarLibro(datos, dune, { estado: 'terminado', nota: 9 }, dia('2027-01-02'))
  const r = resumenAnual(datos, '2027')
  assert.equal(r.paginas, 200)
  assert.equal(r.dias, 1)
  assert.equal(r.notaMedia, 9)
  assert.equal(r.autor, 'Frank Herbert')
  assert.equal(r.terminados.length, 1)
  assert.equal(resumenAnual(datos, '2026').paginas, 100)
})

test('la racha aguanta si hoy aún no ha leído y se corta con un hueco', () => {
  const datos = datosVacios()
  editarLibro(datos, dune, { pagina: 10 }, dia('2027-02-27'))
  editarLibro(datos, dune, { pagina: 20 }, dia('2027-02-28'))
  editarLibro(datos, dune, { pagina: 30 }, dia('2027-03-01'))
  assert.equal(racha(datos, dia('2027-03-01')), 3)
  assert.equal(racha(datos, dia('2027-03-02')), 3)
  assert.equal(racha(datos, dia('2027-03-03')), 0)
})

test('fusionar conserva cambios de dos dispositivos y no resucita lo borrado', () => {
  const movil = datosVacios()
  anadirApunte(movil, { libro: 'dune', tipo: 'cita', texto: 'El miedo mata la mente' }, dia('2027-01-01'))
  const pc = structuredClone(movil)
  borrar(pc, 'apuntes', Object.keys(pc.apuntes)[0], dia('2027-01-02'))
  editarLibro(pc, dune, { nota: 10 }, dia('2027-01-02'))
  fijarObjetivo(movil, '2027', 24, dia('2027-01-03'))

  for (const unido of [fusionar(movil, pc), fusionar(pc, movil)]) {
    assert.equal(Object.values(unido.apuntes)[0].borrado, true)
    assert.equal(unido.libros.dune.nota, 10)
    assert.equal(unido.objetivos['2027'].libros, 24)
    assert.equal(Object.keys(unido.eventos).length, 3)
  }
})

test('sugerir prefiere lo afín y descarta lo ya empezado', () => {
  const datos = datosVacios()
  editarLibro(datos, dune, { estado: 'terminado', nota: 10 })
  const mesias = libro('mesias', { author: 'Frank Herbert' })
  assert.equal(sugerir(datos, [dune, libro('otro'), mesias], () => 0.5)?.libro.slug, 'mesias')
  assert.equal(sugerir(datos, [dune]), undefined)
})

test('el sobre solo se abre con el usuario y la contraseña correctos', async () => {
  const credenciales = { token: 'secreto', repo: 'a/b' }
  const sobre = await cifrar('Mel', 'caballo grapa bateria ñu', credenciales)
  assert.ok(!JSON.stringify(sobre).includes('secreto'))
  assert.deepEqual(await descifrar(sobre, ' mel ', 'caballo grapa bateria ñu'), credenciales)
  assert.equal(await descifrar(sobre, 'Mel', 'otra'), undefined)
  assert.equal(await descifrar(sobre, 'Ana', 'caballo grapa bateria ñu'), undefined)
})

test('la búsqueda ignora tildes, mayúsculas y orden de las palabras', () => {
  assert.ok(coincide(dune, ''))
  assert.ok(coincide(dune, 'HERBERT dune'))
  assert.ok(coincide(dune, 'ficcion'))
  assert.ok(!coincide(dune, 'dune asimov'))
})
