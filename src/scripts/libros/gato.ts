// Drako, el gato del mueble: descansa casi todo el rato y, de vez en cuando, cambia de sitio.
// Alyx, la de la entrada, solo se sienta o se tumba a dormir.

const CLAVE = 'gato:dormido'
const ANCHO = 136
const ALTO = 83
// Centro de la cabeza, que está a la izquierda del dibujo, y centro del cuerpo tumbado
const CABEZA = 42
const CUERPO = 62
const BORDE = 14
const VELOCIDAD = 72
const GRAVEDAD = 1300
// Salto horizontal máximo: más lejos se acerca andando
const ALCANCE = 110
// Tramo máximo por delante de los libros, para no taparlos mucho rato
const CRUCE = 380
const PAUSA_MIN = 7000
const PAUSA_MAX = 16000

type Sitio = { x: number; y: number; derecha?: boolean; fila?: number; sobreLibro?: boolean; tumbado?: boolean }
type Balda = { y: number; sitios: Sitio[]; libros: Sitio[] }

const gato = document.getElementById('gato')!
const gesto = document.getElementById('gato-gesto')!
const alyx = document.getElementById('alyx')!
const mueble = gato.parentElement!
const estante = document.getElementById('estante')!
const boton = document.getElementById('dormir-gato') as HTMLButtonElement
const quieto = matchMedia('(prefers-reduced-motion: reduce)')

let sitio: Sitio
let dormido = localStorage.getItem(CLAVE) === '1'
let aLaVista = false
let temporizador: ReturnType<typeof setTimeout> | undefined
let enMarcha = false
const activas = new Set<Animation>()
// Cambia al recolocar: un paseo a medias se abandona
let turno = 0

const entre = (min: number, max: number) => min + Math.random() * (max - min)
const alguno = <T>(lista: T[]): T | undefined => lista[Math.floor(Math.random() * lista.length)]
const limitar = (x: number) => Math.min(Math.max(x, BORDE), Math.max(BORDE, mueble.clientWidth - BORDE - ANCHO))
const distancia = (s: Sitio) => Math.abs(s.x - sitio.x)
const lejos = (s: Sitio) => distancia(s) > 40
/** Uno de los dos sitios más próximos: los saltos largos parecen teletransportes */
const vecino = (lista: Sitio[]) => alguno([...lista].sort((a, b) => distancia(a) - distancia(b)).slice(0, 2))

const encima = (x: number): Sitio => ({ x: limitar(x), y: -ALTO, tumbado: Math.random() < 0.35 })
const encimaCerca = () => encima(sitio.x + entre(-90, 90))

/** Por balda: huecos donde se le ve al menos la cabeza y libros a los que puede subirse */
function medirBaldas(): Balda[] {
  const origen = mueble.getBoundingClientRect()
  const filas = new Map<number, { izquierda: number; derecha: number; alto: number; libre: boolean }[]>()
  for (const hueco of estante.querySelectorAll<HTMLElement>('.hueco:not([hidden])')) {
    const suelo = Math.round(hueco.querySelector('.etiqueta')!.getBoundingClientRect().top - origen.top)
    const caja = hueco.getBoundingClientRect()
    const estilo = getComputedStyle(hueco)
    const libro = {
      izquierda: caja.left - origen.left + parseFloat(estilo.paddingLeft),
      derecha: caja.right - origen.left - parseFloat(estilo.paddingRight),
      alto: hueco.querySelector<HTMLElement>('.volumen')!.offsetHeight,
      // La tarjeta manuscrita ocupa el sitio del gato
      libre: hueco.querySelector<HTMLElement>('.recomendacion')!.hidden,
    }
    filas.set(suelo, [...(filas.get(suelo) ?? []), libro])
  }

  const fin = mueble.clientWidth - BORDE
  return [...filas].map(([suelo, libros], fila) => {
    const y = suelo - ALTO
    const ultimo = libros.at(-1)!.derecha
    const sitios: Sitio[] = libros.slice(1).map((libro, i) => ({
      x: (libros[i].derecha + libro.izquierda) / 2 - CABEZA,
      y,
      fila,
      derecha: false,
    }))
    if (fin - ultimo >= ANCHO + 24) sitios.push({ x: entre(ultimo + 12, fin - ANCHO), y, fila })
    // Sin sitio para sentarse: el cuerpo queda tras el último libro y asoma la cabeza
    else if (fin - ultimo >= CABEZA + 20) sitios.push({ x: fin - ANCHO, y, fila, derecha: true })

    // Tumbado cabe entre el libro y la balda de arriba. Baja 4px porque el canto del libro está en perspectiva.
    const encimaDeLibros = libros
      .filter((libro) => libro.libre)
      .map((libro) => ({
        x: limitar((libro.izquierda + libro.derecha) / 2 - CUERPO),
        y: y - libro.alto + 4,
        fila,
        sobreLibro: true,
        tumbado: true,
      }))
    return { y, sitios, libros: encimaDeLibros }
  })
}

function poner(nuevo: Sitio) {
  sitio = nuevo
  gato.style.translate = `${nuevo.x}px ${nuevo.y}px`
  gato.classList.toggle('mira-derecha', Boolean(nuevo.derecha))
  gato.classList.toggle('tumbado', Boolean(nuevo.tumbado) || dormido)
}

/** Reproduce una animación. Devuelve false si mientras tanto se ha recolocado al gato. */
async function animar(elemento: HTMLElement, fotogramas: Keyframe[], opciones: KeyframeAnimationOptions): Promise<boolean> {
  const mio = turno
  const animacion = elemento.animate(fotogramas, opciones)
  activas.add(animacion)
  await animacion.finished.catch(() => {})
  activas.delete(animacion)
  return mio === turno
}

const encoger = (scale: string, duration: number) =>
  animar(gesto, [{ scale: '1 1' }, { scale }, { scale: '1 1' }], { duration, easing: 'ease-in-out' })

async function andar(destino: Sitio): Promise<boolean> {
  const { x, y } = sitio
  const haciaDerecha = destino.x > x
  gato.classList.toggle('mira-derecha', haciaDerecha)
  gato.classList.remove('tumbado')
  gato.classList.add('anda')
  // La posición final se fija antes: al terminar la animación no se ve ni un fotograma en el sitio de partida
  gato.style.translate = `${destino.x}px ${destino.y}px`
  const seguir = await animar(gato, [{ translate: `${x}px ${y}px` }, { translate: `${destino.x}px ${destino.y}px` }], {
    duration: (Math.abs(destino.x - x) / VELOCIDAD) * 1000,
    easing: 'cubic-bezier(0.25, 0.1, 0.75, 0.9)',
  })
  if (!seguir) return false
  gato.classList.remove('anda')
  poner({ ...destino, derecha: destino.derecha ?? haciaDerecha })
  return true
}

/** Se agacha, vuela en parábola con el cuerpo inclinado según la trayectoria y amortigua la caída */
async function saltar(destino: Sitio): Promise<boolean> {
  const { x, y } = sitio
  const haciaDerecha = destino.x > x
  gato.classList.remove('tumbado')
  gato.classList.toggle('mira-derecha', haciaDerecha)
  if (!(await encoger('1.07 0.8', 260))) return false

  const cima = Math.min(y, destino.y) - 24
  const subida = Math.sqrt((2 * (y - cima)) / GRAVEDAD)
  const total = subida + Math.sqrt((2 * (destino.y - cima)) / GRAVEDAD)
  const pasos = 16
  const vuelo: Keyframe[] = []
  const giro: Keyframe[] = []
  for (let i = 0; i <= pasos; i++) {
    const t = (total * i) / pasos
    vuelo.push({ translate: `${x + ((destino.x - x) * i) / pasos}px ${cima + (GRAVEDAD * (t - subida) ** 2) / 2}px` })
    // Morro arriba al subir y abajo al caer; empieza y acaba horizontal
    const inclinacion = Math.max(-1, Math.min(1, (subida - t) / 0.35)) * 26 * Math.sin((Math.PI * i) / pasos)
    giro.push({ rotate: `${haciaDerecha ? -inclinacion : inclinacion}deg` })
  }
  gato.classList.add('anda', 'salta')
  gato.style.translate = `${destino.x}px ${destino.y}px`
  const duration = total * 1000
  const [seguir] = await Promise.all([animar(gato, vuelo, { duration }), animar(gesto, giro, { duration })])
  if (!seguir) return false
  gato.classList.remove('anda', 'salta')
  poner({ ...destino, derecha: destino.derecha ?? haciaDerecha })
  return encoger('1.05 0.88', 240)
}

/** Desde lo alto del mueble, camina hasta quedar cerca del destino y salta */
async function bajar(destino: Sitio): Promise<boolean> {
  if (distancia(destino) > ALCANCE) {
    const lado = sitio.x < destino.x ? -1 : 1
    if (!(await andar({ x: limitar(destino.x + lado * entre(40, ALCANCE)), y: sitio.y }))) return false
  }
  return saltar(destino)
}

/** Cruza la primera balda por delante de los libros y vuelve a subirse al mueble */
async function cruzarPorDelante(y: number) {
  const inicio = limitar(sitio.x + entre(-ALCANCE, ALCANCE))
  const fin = limitar(inicio + (inicio < limitar(Infinity) / 2 ? CRUCE : -CRUCE))
  gato.classList.add('delante')
  if (!(await saltar({ x: inicio, y }))) return
  if (!(await andar({ x: fin, y }))) return
  if (await saltar(encimaCerca())) gato.classList.remove('delante')
}

async function pasear() {
  const baldas = medirBaldas()
  const suerte = Math.random()

  if (sitio.fila !== undefined) {
    const { fila } = sitio
    const { libros, sitios } = baldas[fila]
    const hueco = sitio.sobreLibro ? vecino(sitios) : alguno(sitios.filter(lejos))
    if (hueco && suerte < 0.3) return sitio.sobreLibro ? saltar(hueco) : andar(hueco)
    const libro = vecino(libros.filter(lejos))
    if (libro && suerte < 0.55) return saltar(libro)

    // De balda en balda, sin saltarse ninguna; por encima de la primera está el techo del mueble
    const otra = Math.random() < 0.4 ? baldas[fila + 1] : undefined
    const destino = otra ?? baldas[fila - 1]
    const llegada = destino && vecino([...destino.libros, ...destino.sitios])
    return saltar(llegada ?? encimaCerca())
  }

  const primera = baldas[0]
  // Por delante solo si nadie está mirando o eligiendo un libro
  if (primera && suerte < 0.18 && !estante.matches(':hover, :focus-within')) return cruzarPorDelante(primera.y)
  const libro = primera && alguno(primera.libros)
  if (libro && suerte < 0.5) return bajar(libro)
  const hueco = primera && alguno(primera.sitios)
  if (hueco && suerte < 0.75) return bajar(hueco)

  // Hacia el lado con más sitio, para que sea un paseo y no un par de pasos
  const sentido = sitio.x < limitar(Infinity) / 2 ? 1 : -1
  return andar(encima(sitio.x + sentido * entre(90, 320)))
}

function programar() {
  clearTimeout(temporizador)
  if (enMarcha || dormido || quieto.matches || !aLaVista || document.hidden) return
  temporizador = setTimeout(() => void darUnaVuelta(), entre(PAUSA_MIN, PAUSA_MAX))
}

async function darUnaVuelta() {
  const mio = turno
  gato.classList.remove('saluda')
  if (!document.querySelector('dialog[open]')) {
    enMarcha = true
    await pasear()
    if (mio !== turno) return
    enMarcha = false
  }
  pintarSueno()
  if (!dormido) gato.classList.add('saluda')
  programar()
}

/** Alyx se tumba en el momento. Drako, si va de camino, se duerme al llegar. */
function pintarSueno() {
  boton.hidden = false
  boton.textContent = dormido ? 'Despertar a Drako y Alyx' : 'Dormir a Drako y Alyx'
  alyx.classList.toggle('duerme', dormido)
  if (enMarcha) return
  gato.classList.toggle('duerme', dormido)
  gato.classList.toggle('tumbado', dormido || Boolean(sitio.tumbado))
}

/** Vuelve a lo alto del mueble y descarta lo que estuviera haciendo */
function reiniciar() {
  turno++
  enMarcha = false
  for (const animacion of activas) animacion.cancel()
  gato.classList.remove('anda', 'salta', 'delante', 'saluda')
  gato.classList.add('suelto')
  poner({ x: limitar(mueble.clientWidth - ANCHO - 16), y: -ALTO })
  pintarSueno()
  programar()
}

let librosVisibles = ''

/** Al filtrar cambian los huecos: el gato no debe quedarse flotando ni tapado */
export function recolocarGato(forzar = false) {
  const visibles = [...estante.querySelectorAll<HTMLElement>('.hueco:not([hidden])')].map((h) => h.dataset.slug).join()
  if (visibles === librosVisibles && !forzar) return
  librosVisibles = visibles
  reiniciar()
}

boton.addEventListener('click', () => {
  dormido = !dormido
  localStorage.setItem(CLAVE, dormido ? '1' : '0')
  gato.classList.remove('saluda')
  pintarSueno()
  programar()
})

let ancho = 0
new ResizeObserver(() => {
  if (mueble.clientWidth === ancho) return
  ancho = mueble.clientWidth
  reiniciar()
}).observe(mueble)

// Fuera de la pantalla o en segundo plano no gasta nada
new IntersectionObserver(([entrada]) => {
  aLaVista = entrada.isIntersecting
  programar()
}).observe(mueble)
document.addEventListener('visibilitychange', programar)
quieto.addEventListener('change', reiniciar)
