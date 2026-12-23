import { Almacen, type EstadoGuardado } from './almacen'
import { descifrar, type Credenciales, type Sobre } from './cifrado'
import {
  anadirApunte,
  anadirDeseo,
  anotar,
  borrar,
  editarLibro,
  fijarObjetivo,
  racha,
  registroDe,
  resumenAnual,
  sugerir,
  type CambiosLibro,
  type Estado,
  type LibroCatalogo,
  type Recomienda,
} from './datos'
import { recolocarGato } from './gato'

const CLAVE_SESION = 'libreria:sesion'
const NOMBRE_ESTADO: Record<Estado, string> = {
  pendiente: 'Quiero leer',
  leyendo: 'Leyendo',
  terminado: 'Terminado',
  abandonado: 'Abandonado',
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const entrada = (id: string) => $<HTMLInputElement>(id)

const catalogo = JSON.parse($('datos-catalogo').textContent!) as LibroCatalogo[]
const sobre = JSON.parse($('datos-sobre').textContent!) as Sobre | null
const porSlug = new Map(catalogo.map((libro) => [libro.slug, libro]))
const huecos = new Map([...document.querySelectorAll<HTMLElement>('.hueco')].map((li) => [li.dataset.slug!, li]))
const base = document.body.dataset.base!

const ficha = $<HTMLDialogElement>('ficha')
const dialogoEntrada = $<HTMLDialogElement>('entrada')

let almacen: Almacen | undefined
let abierto: LibroCatalogo | undefined
let descargarAlEntrar = false

// ---------- Utilidades ----------

const numero = new Intl.NumberFormat('es')
const decimal = new Intl.NumberFormat('es', { maximumFractionDigits: 1 })
const plural = (n: number, uno: string, varios: string) => `${numero.format(n)} ${n === 1 ? uno : varios}`
const fecha = (dia: string) =>
  new Intl.DateTimeFormat('es', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${dia}T12:00:00`))
const porcentaje = (pagina: number, paginas: number) => Math.floor((pagina / paginas) * 100)

function crear<K extends keyof HTMLElementTagNameMap>(
  etiqueta: K,
  propiedades: Partial<HTMLElementTagNameMap[K]> = {},
  ...hijos: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const elemento = Object.assign(document.createElement(etiqueta), propiedades)
  elemento.append(...hijos)
  return elemento
}

const sinMovimiento = matchMedia('(prefers-reduced-motion: reduce)')

async function transicion(cambio: () => void): Promise<void> {
  if (!document.startViewTransition || sinMovimiento.matches) return cambio()
  await document.startViewTransition(cambio).finished.catch(() => {})
}

// ---------- Sesión ----------

function leerSesion(): Credenciales | undefined {
  const texto = localStorage.getItem(CLAVE_SESION) ?? sessionStorage.getItem(CLAVE_SESION)
  try {
    return texto ? (JSON.parse(texto) as Credenciales) : undefined
  } catch {
    return undefined
  }
}

function borrarSesion() {
  localStorage.removeItem(CLAVE_SESION)
  sessionStorage.removeItem(CLAVE_SESION)
}

function mostrarGuardado(estado: EstadoGuardado) {
  $('guardado').textContent = {
    'guardado': 'Todo guardado',
    'guardando': 'Guardando…',
    'sin-conexion': 'Sin sincronizar. Tus cambios siguen en este navegador.',
  }[estado]
}

function aplicarSesion() {
  const dentro = Boolean(almacen)
  document.body.classList.toggle('dentro', dentro)
  for (const elemento of document.querySelectorAll<HTMLElement>('[data-privado]')) elemento.hidden = !dentro
  if (!dentro) $('guardado').textContent = ''
  pintarDescarga()
}

async function abrirSesion(credenciales: Credenciales) {
  const nuevo = new Almacen(credenciales, mostrarGuardado, () => {
    // El token ya no vale. Lo pendiente queda en el navegador para la próxima entrada.
    if (almacen !== nuevo) return
    if (ficha.open) {
      guardarResena()
      ficha.close()
    }
    cerrarSesion()
    abrirEntrada('La sesión ha caducado. Vuelve a entrar para seguir guardando.')
  })
  almacen = nuevo
  aplicarSesion()
  pintarTodo()
  await nuevo.sincronizar()
  if (almacen === nuevo) {
    pintarTodo()
    // No se pisa lo que esté escribiendo en la ficha
    if (abierto && !ficha.contains(document.activeElement)) pintarFicha()
  }
}

function cerrarSesion() {
  borrarSesion()
  almacen = undefined
  const todos = document.querySelector<HTMLInputElement>('input[name="filtro"][value="todos"]')
  if (todos) todos.checked = true
  aplicarSesion()
  pintarEstante()
}

function abrirEntrada(mensaje = '') {
  const error = document.getElementById('error-entrada')
  if (error) error.textContent = mensaje
  dialogoEntrada.showModal()
}

$('abrir-entrada').addEventListener('click', async () => {
  if (!almacen) return abrirEntrada()
  const actual = almacen
  if (actual.pendiente) await actual.sincronizar()
  if (almacen !== actual) return
  if (!actual.pendiente) actual.olvidar()
  else if (!confirm('Hay cambios sin sincronizar. Se quedarán en este navegador hasta que vuelvas a entrar. ¿Salir?')) return
  cerrarSesion()
})

document.getElementById('formulario-entrada')?.addEventListener('submit', async (evento) => {
  evento.preventDefault()
  const formulario = evento.currentTarget as HTMLFormElement
  const boton = formulario.querySelector<HTMLButtonElement>('[type="submit"]')!
  const campos = new FormData(formulario)
  const error = $('error-entrada')
  error.textContent = ''
  boton.disabled = true
  boton.textContent = 'Entrando…'
  try {
    const credenciales = await descifrar(sobre!, String(campos.get('usuario')), String(campos.get('contrasena')))
    if (!credenciales) {
      error.textContent = 'El usuario o la contraseña no son correctos.'
      entrada('contrasena').select()
      return
    }
    const destino = campos.has('recordar') ? localStorage : sessionStorage
    destino.setItem(CLAVE_SESION, JSON.stringify(credenciales))
    formulario.reset()
    dialogoEntrada.close()
    const descargar = descargarAlEntrar
    void abrirSesion(credenciales)
    if (abierto) pintarFicha()
    if (descargar) void descargarLibro()
  } finally {
    boton.disabled = false
    boton.textContent = 'Entrar'
  }
})

dialogoEntrada.addEventListener('close', () => (descargarAlEntrar = false))

document.getElementById('ver-contrasena')?.addEventListener('click', (evento) => {
  const campo = entrada('contrasena')
  const visible = campo.type === 'text'
  campo.type = visible ? 'password' : 'text'
  const boton = evento.currentTarget as HTMLButtonElement
  boton.textContent = visible ? 'Ver' : 'Ocultar'
  boton.setAttribute('aria-label', visible ? 'Mostrar contraseña' : 'Ocultar contraseña')
})

// ---------- Estantería ----------

function pintarEstante() {
  for (const [slug, hueco] of huecos) {
    const registro = almacen?.datos.libros[slug]
    const avance = registro?.estado === 'leyendo' ? porcentaje(registro.pagina, registro.paginas) : undefined
    hueco.classList.toggle('con-cinta', avance !== undefined)
    hueco.style.setProperty('--avance', String(avance ?? 0))

    const partes: string[] = []
    if (avance !== undefined) partes.push(`Leyendo, ${avance} %`)
    else if (registro?.estado) partes.push(NOMBRE_ESTADO[registro.estado])
    if (registro?.favorito) partes.push('Favorito')
    hueco.querySelector('.etiqueta-estado')!.textContent = partes.join(' · ')

    const tarjeta = hueco.querySelector<HTMLElement>('.recomendacion')!
    const recomendado = registro?.recomienda === 'si'
    tarjeta.hidden = !recomendado && !registro?.nota
    if (!tarjeta.hidden) {
      tarjeta.replaceChildren(
        ...(registro?.nota ? [crear('b', {}, `${registro.nota}/10`)] : []),
        ...(recomendado ? [crear('span', {}, registro?.paraQuien || 'Mel lo recomienda')] : [])
      )
    }
  }
  filtrar()
}

function filtrar() {
  const filtro = document.querySelector<HTMLInputElement>('input[name="filtro"]:checked')?.value ?? 'todos'
  const normalizar = (texto: string) =>
    texto
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
  const busqueda = normalizar((document.getElementById('buscar') as HTMLInputElement | null)?.value.trim() ?? '')
  let visibles = 0
  for (const [slug, hueco] of huecos) {
    const libro = porSlug.get(slug)!
    const registro = almacen?.datos.libros[slug]
    const enEstante = filtro === 'todos' || (filtro === 'favorito' ? registro?.favorito : registro?.estado === filtro)
    const coincide = normalizar([libro.title, libro.author, ...libro.genres].join(' ')).includes(busqueda)
    hueco.hidden = !(enEstante && coincide)
    if (!hueco.hidden) visibles++
  }
  recolocarGato()
  if (catalogo.length === 0) return
  const vacio = $('estante-vacio')
  vacio.hidden = visibles > 0
  vacio.textContent = visibles ? '' : busqueda ? 'No hay ningún libro que coincida.' : 'Esta estantería todavía está vacía.'
}

async function filtrarAnimado() {
  for (const [slug, hueco] of huecos) hueco.style.viewTransitionName = `libro-${slug}`
  await transicion(filtrar)
  for (const hueco of huecos.values()) hueco.style.viewTransitionName = ''
}

$('filtros').addEventListener('change', () => void filtrarAnimado())
document.getElementById('buscar')?.addEventListener('input', filtrar)

for (const [slug, hueco] of huecos) {
  hueco.querySelector('.libro')!.addEventListener('click', () => void abrirFicha(porSlug.get(slug)!))
}

// ---------- Ficha del libro ----------

function editar(cambios: CambiosLibro) {
  if (!almacen || !abierto) return
  const libro = abierto
  almacen.cambiar((datos) => editarLibro(datos, libro, cambios))
  pintarFicha()
  pintarTodo()
}

function portada(libro: LibroCatalogo): HTMLElement {
  if (libro.cover) return crear('img', { src: `${base}libros/portadas/${libro.slug}.webp`, alt: '', width: 480, height: 720 })
  return crear('span', { className: 'tapa-tipografica' }, crear('b', {}, libro.title), crear('span', {}, libro.author ?? ''))
}

function pintarDescarga() {
  if (!abierto) return
  const tamano = `${decimal.format(abierto.size / 1024 / 1024)} MB`
  $('descargar').textContent = almacen ? `Descargar EPUB (${tamano})` : 'Entrar para descargar'
}

function pintarFicha() {
  if (!abierto) return
  const libro = abierto
  $('ficha-titulo').textContent = libro.title
  $('ficha-datos').textContent = [libro.author, libro.year, ...libro.genres].filter(Boolean).join(' · ')
  $('portadilla-titulo').textContent = libro.title
  $('portadilla-autor').textContent = libro.author ?? ''
  $('portadilla-ano').textContent = libro.year ?? ''
  $('ficha-tapa').replaceChildren(portada(libro))
  $('ficha-tapa').dataset.tono = String(libro.tono)
  const sinopsis = $('ficha-sinopsis')
  sinopsis.hidden = !libro.description
  sinopsis.querySelector('p')!.textContent = libro.description ?? ''
  pintarDescarga()
  if (!almacen) return

  const r = registroDe(almacen.datos, libro)
  for (const radio of ficha.querySelectorAll<HTMLInputElement>('input[name="estado"]')) radio.checked = radio.value === r.estado
  for (const radio of ficha.querySelectorAll<HTMLInputElement>('input[name="recomienda"]')) radio.checked = radio.value === r.recomienda
  entrada('ficha-avance').max = entrada('ficha-pagina').max = String(r.paginas)
  entrada('ficha-pagina').value = String(r.pagina)
  entrada('ficha-paginas').value = String(r.paginas)
  entrada('ficha-avance').value = String(r.pagina)
  pintarAvance()
  entrada('ficha-favorito').checked = Boolean(r.favorito)
  entrada('ficha-spoiler').checked = Boolean(r.spoiler)
  entrada('ficha-para').value = r.paraQuien ?? ''
  entrada('ficha-nota').value = String(r.nota ?? 0)
  pintarNota()
  const resena = $<HTMLTextAreaElement>('ficha-resena')
  if (document.activeElement !== resena) resena.value = r.resena ?? ''

  const fechas: string[] = []
  if (r.empezado) fechas.push(`Empezado el ${fecha(r.empezado)}.`)
  if (r.terminados.length) fechas.push(`Terminado el ${fecha(r.terminados.at(-1)!)}.`)
  if (r.terminados.length > 1) fechas.push(`Lo has leído ${r.terminados.length} veces.`)
  $('ficha-fechas').textContent = fechas.join(' ')
  pintarApuntes()
}

function pintarAvance() {
  const rango = entrada('ficha-avance')
  const pct = porcentaje(rango.valueAsNumber, Number(rango.max))
  rango.style.setProperty('--avance', `${pct}%`)
  rango.setAttribute('aria-valuetext', `Página ${rango.value} de ${rango.max}`)
  $('ficha-porcentaje').textContent = `${pct} %`
}

function pintarNota() {
  const rango = entrada('ficha-nota')
  const texto = rango.value === '0' ? 'Sin nota' : `${rango.value} de 10`
  rango.style.setProperty('--valor', rango.value)
  rango.setAttribute('aria-valuetext', texto)
  $('ficha-nota-texto').textContent = texto
}

/** Oculta el texto tras un botón cuando está marcado como spoiler */
function textoProtegido(texto: string, spoiler?: boolean): HTMLElement {
  const parrafo = crear('p', {}, texto)
  if (!spoiler) return parrafo
  return crear('details', { className: 'spoiler' }, crear('summary', {}, 'Tiene spoilers. Mostrar'), parrafo)
}

function pintarApuntes() {
  if (!almacen || !abierto) return
  const slug = abierto.slug
  const apuntes = Object.values(almacen.datos.apuntes)
    .filter((a) => a.libro === slug && !a.borrado)
    .sort((a, b) => b.act - a.act)
  $('apuntes').replaceChildren(
    ...apuntes.map((a) => {
      const quitar = crear('button', { type: 'button', className: 'enlace' }, 'Borrar')
      quitar.setAttribute('aria-label', `Borrar ${a.tipo === 'cita' ? 'la cita' : 'el apunte'}: ${a.texto.slice(0, 40)}`)
      quitar.addEventListener('click', () => {
        almacen?.cambiar((datos) => borrar(datos, 'apuntes', a.id))
        pintarApuntes()
        pintarAno()
        $('apunte-texto').focus()
      })
      const pie = [a.pagina !== undefined && `Página ${a.pagina}`, fecha(a.dia)].filter(Boolean).join(' · ')
      return crear('li', { className: a.tipo }, textoProtegido(a.texto, a.spoiler), crear('footer', {}, crear('span', {}, pie), quitar))
    })
  )
}

function elegirPestana(pestana: HTMLElement) {
  for (const otra of ficha.querySelectorAll<HTMLElement>('[role="tab"]')) {
    const activa = otra === pestana
    otra.setAttribute('aria-selected', String(activa))
    otra.tabIndex = activa ? 0 : -1
    $(otra.getAttribute('aria-controls')!).hidden = !activa
  }
}

const pestanas = [...ficha.querySelectorAll<HTMLElement>('[role="tab"]')]
pestanas.forEach((pestana, i) => {
  pestana.addEventListener('click', () => elegirPestana(pestana))
  pestana.addEventListener('keydown', (evento) => {
    const salto = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: pestanas.length - 1 }[evento.key]
    if (salto === undefined) return
    evento.preventDefault()
    const siguiente = pestanas[(salto + pestanas.length) % pestanas.length]
    elegirPestana(siguiente)
    siguiente.focus()
  })
})

async function abrirFicha(libro: LibroCatalogo) {
  if (ficha.open) return
  abierto = libro
  $('error-descarga').textContent = ''
  elegirPestana(pestanas[0])
  pintarFicha()
  entrada('ficha-sinopsis').toggleAttribute('open', !almacen)
  const tapa = huecos.get(libro.slug)!.querySelector<HTMLElement>('.tapa')!
  const destino = $('ficha-tapa')
  // La tapa del estante viaja hasta la ficha y, al llegar, el libro se abre
  tapa.style.viewTransitionName = 'tapa-abierta'
  await transicion(() => {
    tapa.style.viewTransitionName = ''
    destino.style.viewTransitionName = 'tapa-abierta'
    ficha.showModal()
    $('ficha-titulo').focus({ preventScroll: true })
  })
  destino.style.viewTransitionName = ''
  ficha.classList.add('libro-abierto')
}

function guardarResena() {
  if (!almacen || !abierto) return
  const texto = $<HTMLTextAreaElement>('ficha-resena').value.trim()
  if (texto !== (registroDe(almacen.datos, abierto).resena ?? '')) editar({ resena: texto })
}

ficha.addEventListener('close', () => {
  guardarResena()
  const libro = abierto
  abierto = undefined
  ficha.classList.remove('libro-abierto')
  $<HTMLFormElement>('formulario-apunte').reset()
  if (libro) huecos.get(libro.slug)?.querySelector<HTMLElement>('.libro')?.focus({ preventScroll: true })
})

$('ficha-estado').addEventListener('change', (e) => editar({ estado: (e.target as HTMLInputElement).value as Estado }))
$('ficha-recomienda').addEventListener('change', (e) => editar({ recomienda: (e.target as HTMLInputElement).value as Recomienda }))
entrada('ficha-avance').addEventListener('input', () => {
  entrada('ficha-pagina').value = entrada('ficha-avance').value
  pintarAvance()
})
entrada('ficha-avance').addEventListener('change', () => editar({ pagina: entrada('ficha-avance').valueAsNumber }))
entrada('ficha-pagina').addEventListener('change', () => editar({ pagina: entrada('ficha-pagina').valueAsNumber }))
entrada('ficha-paginas').addEventListener('change', () => editar({ paginas: entrada('ficha-paginas').valueAsNumber }))
entrada('ficha-favorito').addEventListener('change', () => editar({ favorito: entrada('ficha-favorito').checked }))
entrada('ficha-spoiler').addEventListener('change', () => editar({ spoiler: entrada('ficha-spoiler').checked }))
entrada('ficha-para').addEventListener('change', () => editar({ paraQuien: entrada('ficha-para').value.trim() }))
entrada('ficha-nota').addEventListener('input', pintarNota)
entrada('ficha-nota').addEventListener('change', () => editar({ nota: entrada('ficha-nota').valueAsNumber || undefined }))
$('ficha-resena').addEventListener('change', guardarResena)

$('formulario-apunte').addEventListener('submit', (evento) => {
  evento.preventDefault()
  const formulario = evento.currentTarget as HTMLFormElement
  const campos = new FormData(formulario)
  const texto = String(campos.get('texto')).trim()
  if (!almacen || !abierto || !texto) return
  const libro = abierto.slug
  const pagina = campos.get('pagina') ? Number(campos.get('pagina')) : undefined
  const tipo = campos.get('tipo') === 'apunte' ? 'apunte' : 'cita'
  almacen.cambiar((datos) => anadirApunte(datos, { libro, tipo, texto, pagina, spoiler: campos.has('spoiler') }))
  formulario.reset()
  formulario.querySelector<HTMLInputElement>(`input[value="${tipo}"]`)!.checked = true
  pintarApuntes()
  pintarAno()
})

// ---------- Descarga ----------

async function descargarLibro() {
  if (!almacen || !abierto) return
  const libro = abierto
  const boton = $<HTMLButtonElement>('descargar')
  const error = $('error-descarga')
  error.textContent = ''
  boton.disabled = true
  boton.textContent = 'Descargando…'
  try {
    const url = URL.createObjectURL(await almacen.descargar(libro.file))
    const nombre = [libro.title, libro.author]
      .filter(Boolean)
      .join(' - ')
      .replace(/[\\/:*?"<>|]/g, '')
    crear('a', { href: url, download: `${nombre}.epub` }).click()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
    almacen.cambiar((datos) => anotar(datos, { tipo: 'descarga', libro: libro.slug }))
  } catch (causa) {
    console.error('No se pudo descargar el libro', causa)
    error.textContent = 'No se ha podido descargar. Comprueba la conexión y vuelve a intentarlo.'
  } finally {
    boton.disabled = false
    pintarDescarga()
  }
}

$('descargar').addEventListener('click', () => {
  if (almacen) return void descargarLibro()
  abrirEntrada()
  descargarAlEntrar = true
})

// ---------- Mesilla ----------

function pintarMesa() {
  if (!almacen) return
  const datos = almacen.datos
  const leyendo = catalogo.filter((l) => datos.libros[l.slug]?.estado === 'leyendo')
  $('mesa-vacia').hidden = leyendo.length > 0
  $('leyendo').replaceChildren(
    ...leyendo.map((libro) => {
      const r = datos.libros[libro.slug]
      const pagina = crear('input', { type: 'number', min: '0', max: String(r.paginas), value: String(r.pagina), required: true })
      pagina.inputMode = 'numeric'
      pagina.setAttribute('aria-label', `Página por la que vas en ${libro.title}`)
      const formulario = crear(
        'form',
        { className: 'fila' },
        crear('span', {}, 'Voy por la'),
        pagina,
        crear('span', {}, `de ${r.paginas}`),
        crear('button', { type: 'submit', className: 'boton' }, 'Marcar')
      )
      formulario.addEventListener('submit', (evento) => {
        evento.preventDefault()
        almacen?.cambiar((d) => editarLibro(d, libro, { pagina: pagina.valueAsNumber }))
        pintarTodo()
        const mismo = [...document.querySelectorAll<HTMLInputElement>('#leyendo input')].find((i) => i.ariaLabel === pagina.ariaLabel)
        ;(mismo ?? $('sugerir')).focus()
      })
      const abrir = crear('button', { type: 'button', className: 'enlace titulo-mesa' }, libro.title)
      abrir.addEventListener('click', () => void abrirFicha(libro))
      const tapa = crear('span', { className: 'tapa' }, portada(libro))
      tapa.dataset.tono = String(libro.tono)
      const barra = crear('progress', { max: r.paginas, value: r.pagina })
      barra.setAttribute('aria-label', `Avance en ${libro.title}`)
      return crear('li', {}, tapa, crear('div', {}, abrir, barra, formulario))
    })
  )
}

$('sugerir').addEventListener('click', () => {
  if (!almacen) return
  const idea = sugerir(almacen.datos, catalogo)
  const caja = $('sugerencia')
  if (!idea) {
    caja.textContent = 'Ya has empezado todos los libros de la tienda. Toca hacer un pedido al librero.'
    return
  }
  const abrir = crear('button', { type: 'button', className: 'enlace' }, idea.libro.title)
  abrir.addEventListener('click', () => void abrirFicha(idea.libro))
  caja.replaceChildren('Prueba con ', abrir, `, ${idea.motivo}.`)
})

// ---------- Año y pedidos ----------

const selectorAno = $<HTMLSelectElement>('ano')

function pintarAno() {
  if (!almacen) return
  const datos = almacen.datos
  const actual = new Date().getFullYear()
  const anos = new Set([String(actual + 1), String(actual), ...Object.values(datos.eventos).map((e) => e.dia.slice(0, 4))])
  const elegido = selectorAno.value || String(actual)
  selectorAno.replaceChildren(
    ...[...anos]
      .sort()
      .reverse()
      .map((a) => crear('option', { value: a, selected: a === elegido }, a))
  )

  const resumen = resumenAnual(datos, elegido)
  const reto = datos.objetivos[elegido]?.libros
  const leidos = resumen.terminados.length
  if (document.activeElement !== entrada('reto')) entrada('reto').value = reto ? String(reto) : ''
  $('reto-texto').textContent = !reto
    ? 'Fija un reto y cada libro que termines ocupará su hueco en este estante.'
    : leidos >= reto
      ? `¡Reto conseguido! ${plural(leidos, 'libro terminado', 'libros terminados')} de ${reto}.`
      : `Llevas ${leidos} de ${reto}. ${reto - leidos === 1 ? 'Te falta' : 'Te faltan'} ${plural(reto - leidos, 'libro', 'libros')}.`

  const lomos = resumen.terminados.map(({ slug, registro }, i) => {
    const li = crear('li', { className: 'lomo-leido' }, crear('span', {}, registro.titulo))
    li.dataset.tono = String(porSlug.get(slug)?.tono ?? i % 6)
    return li
  })
  const pendientes = Array.from({ length: Math.max(0, (reto ?? 0) - leidos) }, () => {
    const li = crear('li', { className: 'lomo-vacio' })
    li.setAttribute('aria-hidden', 'true')
    return li
  })
  $('reto-estante').replaceChildren(...lomos, ...pendientes)
  $('reto-estante').hidden = lomos.length + pendientes.length === 0

  const cifras: [string, string | undefined][] = [
    ['Racha actual', plural(racha(datos), 'día', 'días')],
    ['Días leyendo', numero.format(resumen.dias)],
    ['Páginas leídas', numero.format(resumen.paginas)],
    ['Citas guardadas', numero.format(resumen.citas)],
    ['Nota media', resumen.notaMedia && decimal.format(resumen.notaMedia)],
    ['Autor más leído', resumen.autor],
    ['Género más leído', resumen.genero],
  ].map(([nombre, valor]) => [nombre as string, valor || undefined])
  $('cifras').replaceChildren(
    ...cifras.flatMap(([nombre, valor]) => (valor ? [crear('div', {}, crear('dt', {}, nombre), crear('dd', {}, valor))] : []))
  )
}

selectorAno.addEventListener('change', pintarAno)

$('formulario-reto').addEventListener('submit', (evento) => {
  evento.preventDefault()
  almacen?.cambiar((datos) => fijarObjetivo(datos, selectorAno.value, entrada('reto').valueAsNumber))
  pintarAno()
})

function pintarPedidos() {
  if (!almacen) return
  const pedidos = Object.values(almacen.datos.deseos)
    .filter((d) => !d.borrado)
    .sort((a, b) => b.act - a.act)
  $('pedidos').replaceChildren(
    ...pedidos.map((d) => {
      const quitar = crear('button', { type: 'button', className: 'enlace' }, 'Quitar')
      quitar.setAttribute('aria-label', `Quitar ${d.titulo}`)
      quitar.addEventListener('click', () => {
        almacen?.cambiar((datos) => borrar(datos, 'deseos', d.id))
        pintarPedidos()
        entrada('deseo-titulo').focus()
      })
      return crear(
        'li',
        {},
        crear('b', {}, d.titulo),
        ...(d.autor ? [crear('span', {}, d.autor)] : []),
        ...(d.motivo ? [crear('p', {}, d.motivo)] : []),
        crear('footer', {}, crear('span', {}, fecha(d.dia)), quitar)
      )
    })
  )
}

$('formulario-deseo').addEventListener('submit', (evento) => {
  evento.preventDefault()
  const formulario = evento.currentTarget as HTMLFormElement
  const campos = new FormData(formulario)
  const texto = (nombre: string) => String(campos.get(nombre)).trim()
  if (!almacen || !texto('titulo')) return
  almacen.cambiar((datos) =>
    anadirDeseo(datos, { titulo: texto('titulo'), autor: texto('autor') || undefined, motivo: texto('motivo') || undefined })
  )
  formulario.reset()
  pintarPedidos()
  entrada('deseo-titulo').focus()
})

function pintarTodo() {
  pintarEstante()
  pintarMesa()
  pintarAno()
  pintarPedidos()
}

// ---------- Diálogos y arranque ----------

for (const dialogo of [ficha, dialogoEntrada]) {
  dialogo.querySelectorAll('[data-cerrar]').forEach((boton) => boton.addEventListener('click', () => dialogo.close()))

  // Safari no admite closedby: se cierra a mano al pulsar y soltar fuera
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const fuera = (e: PointerEvent) => {
      const r = dialogo.getBoundingClientRect()
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
    }
    let pulsadoFuera = false
    dialogo.addEventListener('pointerdown', (e) => (pulsadoFuera = fuera(e)))
    dialogo.addEventListener('pointerup', (e) => {
      if (pulsadoFuera && fuera(e)) dialogo.close()
    })
  }
}

// Al cambiar de pestaña o bloquear el móvil se sube lo pendiente; al volver se recoge lo de otros dispositivos
document.addEventListener('visibilitychange', async () => {
  const actual = almacen
  if (!actual) return
  if (document.visibilityState === 'hidden') {
    guardarResena()
    if (actual.pendiente) void actual.sincronizar()
    return
  }
  await actual.sincronizar()
  if (almacen === actual && !ficha.open && !document.activeElement?.matches('input, textarea, select')) pintarTodo()
})

window.addEventListener('online', () => void almacen?.sincronizar())

// Si el build ya no trae login, una sesión recordada de antes tampoco debe valer
const sesion = sobre ? leerSesion() : undefined
if (sesion) void abrirSesion(sesion)
