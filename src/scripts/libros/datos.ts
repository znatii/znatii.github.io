// Modelo de datos de la librería. Sin DOM ni red, para poder probarlo aislado.

export type Estado = 'pendiente' | 'leyendo' | 'terminado' | 'abandonado'
export type Recomienda = 'si' | 'depende' | 'no'

export type LibroCatalogo = {
  slug: string
  file: string
  title: string
  author?: string
  description?: string
  genres: string[]
  year?: string
  pages: number
  size: number
  cover: boolean
  tono: number
}

const normalizar = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

/** Busca cada palabra en título, autor y géneros, en cualquier orden y sin distinguir tildes ni mayúsculas */
export function coincide(libro: LibroCatalogo, busqueda: string): boolean {
  const texto = normalizar([libro.title, libro.author, ...libro.genres].join(' '))
  return normalizar(busqueda)
    .split(/\s+/)
    .every((palabra) => texto.includes(palabra))
}

export type Registro = {
  // Copia del catálogo: el rewind debe funcionar aunque el libro se retire
  titulo: string
  autor?: string
  generos: string[]
  estado?: Estado
  pagina: number
  paginas: number
  nota?: number
  resena?: string
  spoiler?: boolean
  recomienda?: Recomienda
  paraQuien?: string
  favorito?: boolean
  empezado?: string
  terminados: string[]
  act: number
}

export type Apunte = {
  id: string
  libro: string
  tipo: 'cita' | 'apunte'
  texto: string
  pagina?: number
  spoiler?: boolean
  dia: string
  act: number
  borrado?: boolean
}

export type Deseo = { id: string; titulo: string; autor?: string; motivo?: string; dia: string; act: number; borrado?: boolean }

type DetalleEvento =
  | { tipo: 'estado'; libro: string; de?: Estado; a: Estado }
  // implicito: páginas completadas al marcar "terminado", no una sesión de lectura
  | { tipo: 'progreso'; libro: string; de: number; a: number; paginas: number; implicito?: boolean }
  | { tipo: 'terminado'; libro: string; paginas: number; empezado?: string }
  | { tipo: 'nota'; libro: string; nota: number }
  | { tipo: 'resena'; libro: string; palabras: number }
  | { tipo: 'recomienda'; libro: string; valor: Recomienda }
  | { tipo: 'favorito'; libro: string; valor: boolean }
  | { tipo: 'cita' | 'apunte'; libro: string; id: string }
  | { tipo: 'descarga'; libro: string }
  | { tipo: 'deseo'; id: string }
  | { tipo: 'objetivo'; ano: string; libros: number }

/** Registro histórico, solo se añade: es la fuente del rewind anual */
export type Evento = DetalleEvento & { id: string; t: string; dia: string; hora: number }

export type Datos = {
  v: 1
  libros: Record<string, Registro>
  apuntes: Record<string, Apunte>
  deseos: Record<string, Deseo>
  objetivos: Record<string, { libros: number; act: number }>
  eventos: Record<string, Evento>
}

export const datosVacios = (): Datos => ({ v: 1, libros: {}, apuntes: {}, deseos: {}, objetivos: {}, eventos: {} })

export function diaLocal(fecha: Date): string {
  const dos = (n: number) => String(n).padStart(2, '0')
  return `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`
}

// Siempre posterior a la versión editada, aunque el reloj del dispositivo vaya atrasado
const marca = (ahora: Date, anterior = 0) => Math.max(ahora.getTime(), anterior + 1)

export function anotar(datos: Datos, detalle: DetalleEvento, ahora = new Date()): void {
  const id = crypto.randomUUID()
  datos.eventos[id] = { ...detalle, id, t: ahora.toISOString(), dia: diaLocal(ahora), hora: ahora.getHours() }
}

export function registroDe(datos: Datos, libro: LibroCatalogo): Registro {
  return (
    datos.libros[libro.slug] ?? {
      titulo: libro.title,
      autor: libro.author,
      generos: libro.genres,
      pagina: 0,
      paginas: libro.pages,
      terminados: [],
      act: 0,
    }
  )
}

export type CambiosLibro = Partial<
  Pick<Registro, 'estado' | 'pagina' | 'paginas' | 'nota' | 'resena' | 'spoiler' | 'recomienda' | 'paraQuien' | 'favorito'>
>

const contarPalabras = (texto: string) => texto.split(/\s+/).filter(Boolean).length

export function editarLibro(datos: Datos, libro: LibroCatalogo, cambios: CambiosLibro, ahora = new Date()): Registro {
  const antes = registroDe(datos, libro)
  const hoy = diaLocal(ahora)
  const r: Registro = { ...antes, ...cambios, terminados: [...antes.terminados] }

  r.paginas = Math.max(1, Math.round(r.paginas) || antes.paginas)
  r.pagina = Math.min(r.paginas, Math.max(0, Math.round(r.pagina) || 0))

  // La página manda sobre el estado, salvo que se cambie el estado a mano
  if (cambios.pagina !== undefined && cambios.estado === undefined) {
    if (r.pagina === r.paginas) r.estado = 'terminado'
    else if (r.pagina > 0) r.estado = 'leyendo'
  }

  const cambiaEstado = r.estado !== antes.estado
  if (cambiaEstado && r.estado === 'terminado') {
    r.pagina = r.paginas
    r.empezado ??= hoy
    r.terminados.push(hoy)
  }
  if (cambiaEstado && antes.estado === 'terminado') {
    // Desmarcar el mismo día es corregir un error; más tarde es una relectura
    if (r.terminados.at(-1) === hoy) {
      r.terminados.pop()
    } else {
      r.empezado = undefined
      if (cambios.pagina === undefined) r.pagina = 0
    }
  }
  if (r.estado === 'terminado') r.pagina = r.paginas
  if (r.estado === 'leyendo') r.empezado ??= hoy

  r.act = marca(ahora, antes.act)
  datos.libros[libro.slug] = r

  const slug = libro.slug
  if (cambiaEstado && r.estado) anotar(datos, { tipo: 'estado', libro: slug, de: antes.estado, a: r.estado }, ahora)
  if (r.pagina !== antes.pagina) {
    const implicito = cambios.pagina === undefined
    anotar(
      datos,
      { tipo: 'progreso', libro: slug, de: antes.pagina, a: r.pagina, paginas: r.paginas, ...(implicito && { implicito }) },
      ahora
    )
  }
  if (cambiaEstado && r.estado === 'terminado') {
    anotar(datos, { tipo: 'terminado', libro: slug, paginas: r.paginas, empezado: r.empezado }, ahora)
  }
  if (r.nota && r.nota !== antes.nota) anotar(datos, { tipo: 'nota', libro: slug, nota: r.nota }, ahora)
  if (r.resena && r.resena !== antes.resena) {
    anotar(datos, { tipo: 'resena', libro: slug, palabras: contarPalabras(r.resena) }, ahora)
  }
  if (r.recomienda && r.recomienda !== antes.recomienda) {
    anotar(datos, { tipo: 'recomienda', libro: slug, valor: r.recomienda }, ahora)
  }
  if (Boolean(r.favorito) !== Boolean(antes.favorito)) {
    anotar(datos, { tipo: 'favorito', libro: slug, valor: Boolean(r.favorito) }, ahora)
  }
  return r
}

export function anadirApunte(
  datos: Datos,
  apunte: Pick<Apunte, 'libro' | 'tipo' | 'texto' | 'pagina' | 'spoiler'>,
  ahora = new Date()
): void {
  const id = crypto.randomUUID()
  datos.apuntes[id] = { ...apunte, id, dia: diaLocal(ahora), act: marca(ahora) }
  anotar(datos, { tipo: apunte.tipo, libro: apunte.libro, id }, ahora)
}

export function anadirDeseo(datos: Datos, deseo: Pick<Deseo, 'titulo' | 'autor' | 'motivo'>, ahora = new Date()): void {
  const id = crypto.randomUUID()
  datos.deseos[id] = { ...deseo, id, dia: diaLocal(ahora), act: marca(ahora) }
  anotar(datos, { tipo: 'deseo', id }, ahora)
}

/** Deja una marca de borrado para que otro dispositivo no lo resucite al sincronizar */
export function borrar(datos: Datos, lista: 'apuntes' | 'deseos', id: string, ahora = new Date()): void {
  const elemento = datos[lista][id]
  if (!elemento) return
  elemento.borrado = true
  elemento.act = marca(ahora, elemento.act)
}

export function fijarObjetivo(datos: Datos, ano: string, libros: number, ahora = new Date()): void {
  datos.objetivos[ano] = { libros, act: marca(ahora, datos.objetivos[ano]?.act) }
  anotar(datos, { tipo: 'objetivo', ano, libros }, ahora)
}

function fusionarPorFecha<T extends { act: number }>(a: Record<string, T>, b: Record<string, T>): Record<string, T> {
  const resultado = { ...a }
  for (const [clave, valor] of Object.entries(b)) {
    if (!resultado[clave] || valor.act > resultado[clave].act) resultado[clave] = valor
  }
  return resultado
}

/** Une dos copias: gana la versión más reciente de cada elemento y se conservan todos los eventos */
export function fusionar(a: Datos, b: Datos): Datos {
  return {
    v: 1,
    libros: fusionarPorFecha(a.libros, b.libros),
    apuntes: fusionarPorFecha(a.apuntes, b.apuntes),
    deseos: fusionarPorFecha(a.deseos, b.deseos),
    objetivos: fusionarPorFecha(a.objetivos, b.objetivos),
    eventos: { ...a.eventos, ...b.eventos },
  }
}

export type Resumen = {
  terminados: { slug: string; registro: Registro; dia: string }[]
  paginas: number
  dias: number
  notaMedia?: number
  autor?: string
  genero?: string
  citas: number
}

function masRepetido(valores: string[]): string | undefined {
  const cuenta = new Map<string, number>()
  for (const valor of valores) cuenta.set(valor, (cuenta.get(valor) ?? 0) + 1)
  return [...cuenta].sort((a, b) => b[1] - a[1])[0]?.[0]
}

const TIPOS_LECTURA = new Set(['progreso', 'cita', 'apunte'])
const esLectura = (e: Evento) => TIPOS_LECTURA.has(e.tipo) && !(e.tipo === 'progreso' && (e.implicito || e.a <= e.de))

export function resumenAnual(datos: Datos, ano: string): Resumen {
  const eventos = Object.values(datos.eventos).filter((e) => e.dia.startsWith(ano))
  const terminados = Object.entries(datos.libros)
    .flatMap(([slug, registro]) => registro.terminados.filter((d) => d.startsWith(ano)).map((dia) => ({ slug, registro, dia })))
    .sort((a, b) => a.dia.localeCompare(b.dia))
  const notas = [...new Set(terminados.map((t) => t.registro))].flatMap((r) => (r.nota ? [r.nota] : []))

  // Suma con signo: corregir una página mal puesta resta lo que sobraba. Reiniciar una relectura no resta.
  let paginas = 0
  for (const e of eventos) if (e.tipo === 'progreso' && !(e.implicito && e.a < e.de)) paginas += e.a - e.de

  return {
    terminados,
    paginas: Math.max(0, paginas),
    dias: new Set(eventos.filter(esLectura).map((e) => e.dia)).size,
    notaMedia: notas.length ? notas.reduce((a, b) => a + b, 0) / notas.length : undefined,
    autor: masRepetido(terminados.flatMap((t) => (t.registro.autor ? [t.registro.autor] : []))),
    genero: masRepetido(terminados.flatMap((t) => t.registro.generos)),
    citas: Object.values(datos.apuntes).filter((a) => !a.borrado && a.tipo === 'cita' && a.dia.startsWith(ano)).length,
  }
}

/** Días seguidos leyendo. Si hoy aún no ha leído, la racha de ayer sigue viva. */
export function racha(datos: Datos, hoy = new Date()): number {
  const dias = new Set(
    Object.values(datos.eventos)
      .filter(esLectura)
      .map((e) => e.dia)
  )
  const dia = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate(), 12)
  if (!dias.has(diaLocal(dia))) dia.setDate(dia.getDate() - 1)
  let total = 0
  while (dias.has(diaLocal(dia))) {
    total++
    dia.setDate(dia.getDate() - 1)
  }
  return total
}

/** Elige la siguiente lectura entre lo no empezado, según lo que mejor ha puntuado */
export function sugerir(datos: Datos, catalogo: LibroCatalogo[], azar = Math.random): { libro: LibroCatalogo; motivo: string } | undefined {
  const gustos = new Map<string, number>()
  for (const r of Object.values(datos.libros)) {
    if (!r.nota) continue
    for (const clave of [r.autor, ...r.generos]) if (clave) gustos.set(clave, (gustos.get(clave) ?? 0) + r.nota - 5)
  }
  const candidatos = catalogo
    .filter((l) => [undefined, 'pendiente'].includes(datos.libros[l.slug]?.estado))
    .map((libro) => {
      const claves = [libro.author, ...libro.genres].filter((c): c is string => Boolean(c))
      const afin = claves.filter((c) => (gustos.get(c) ?? 0) > 0).sort((a, b) => gustos.get(b)! - gustos.get(a)!)[0]
      const enLista = datos.libros[libro.slug]?.estado === 'pendiente'
      const puntos = claves.reduce((suma, c) => suma + (gustos.get(c) ?? 0), 0) + (enLista ? 3 : 0) + azar() * 4
      const motivo = afin ? `porque te gustó «${afin}»` : enLista ? 'porque lo tenías en «Quiero leer»' : 'porque aún no lo has abierto'
      return { libro, motivo, puntos }
    })
    .sort((a, b) => b.puntos - a.puntos)
  return candidatos[0]
}
