// El gato del mueble: descansa casi todo el rato y, de vez en cuando, cambia de sitio.

const CLAVE = 'gato:dormido'
const ANCHO = 136
const ALTO = 83
// Centro de la cabeza, que está a la izquierda del dibujo
const CABEZA = 42
const BORDE = 14
const VELOCIDAD = 75
// Tramo máximo por delante de los libros, para no taparlos mucho rato
const CRUCE = 380
const PAUSA_MIN = 7000
const PAUSA_MAX = 16000

type Sitio = { x: number; y: number; derecha?: boolean; fila?: number }

const gato = document.getElementById('gato')!
const mueble = gato.parentElement!
const estante = document.getElementById('estante')!
const boton = document.getElementById('dormir-gato') as HTMLButtonElement
const quieto = matchMedia('(prefers-reduced-motion: reduce)')

let sitio: Sitio
let dormido = localStorage.getItem(CLAVE) === '1'
let aLaVista = false
let temporizador: ReturnType<typeof setTimeout> | undefined
let animacion: Animation | undefined
// Cambia al recolocar: un paseo a medias se abandona
let turno = 0

const entre = (min: number, max: number) => min + Math.random() * (max - min)
const alguno = <T>(lista: T[]): T | undefined => lista[Math.floor(Math.random() * lista.length)]
const limitar = (x: number) => Math.min(Math.max(x, BORDE), Math.max(BORDE, mueble.clientWidth - BORDE - ANCHO))

const encima = (): Sitio => ({ x: limitar(entre(0, mueble.clientWidth)), y: -ALTO, derecha: Math.random() < 0.5 })

/** Altura de cada balda y sitios donde se le ve al menos la cabeza entre los libros */
function medirBaldas(): { y: number; sitios: Sitio[] }[] {
  const origen = mueble.getBoundingClientRect()
  const filas = new Map<number, { izquierda: number; derecha: number }[]>()
  for (const hueco of estante.querySelectorAll<HTMLElement>('.hueco:not([hidden])')) {
    const suelo = Math.round(hueco.querySelector('.etiqueta')!.getBoundingClientRect().top - origen.top)
    const caja = hueco.getBoundingClientRect()
    const estilo = getComputedStyle(hueco)
    const libro = {
      izquierda: caja.left - origen.left + parseFloat(estilo.paddingLeft),
      derecha: caja.right - origen.left - parseFloat(estilo.paddingRight),
    }
    filas.set(suelo, [...(filas.get(suelo) ?? []), libro])
  }

  const fin = mueble.clientWidth - BORDE
  return [...filas].map(([suelo, libros], fila) => {
    const y = suelo - ALTO
    const sitios: Sitio[] = libros.slice(1).map((libro, i) => ({
      x: (libros[i].derecha + libro.izquierda) / 2 - CABEZA,
      y,
      fila,
    }))
    const libre = fin - libros.at(-1)!.derecha
    if (libre >= ANCHO + 24) sitios.push({ x: entre(libros.at(-1)!.derecha + 12, fin - ANCHO), y, fila })
    // Sin sitio para sentarse: el cuerpo queda tras el último libro y asoma la cabeza
    else if (libre >= CABEZA + 20) sitios.push({ x: fin - ANCHO, y, fila, derecha: true })
    return { y, sitios }
  })
}

function poner(nuevo: Sitio) {
  sitio = nuevo
  gato.style.translate = `${nuevo.x}px ${nuevo.y}px`
  gato.classList.toggle('mira-derecha', Boolean(nuevo.derecha))
}

async function mover(destino: Sitio, fotogramas: Keyframe[], opciones: KeyframeAnimationOptions): Promise<boolean> {
  const mio = turno
  gato.classList.toggle('mira-derecha', destino.x > sitio.x)
  gato.classList.add('anda')
  animacion = gato.animate(fotogramas, opciones)
  await animacion.finished.catch(() => {})
  if (mio !== turno) return false
  gato.classList.remove('anda')
  poner(destino)
  return true
}

const andar = (destino: Sitio) =>
  mover(destino, [{ translate: `${sitio.x}px ${sitio.y}px` }, { translate: `${destino.x}px ${destino.y}px` }], {
    duration: (Math.abs(destino.x - sitio.x) / VELOCIDAD) * 1000,
    easing: 'ease-in-out',
  })

function saltar(destino: Sitio) {
  const cima = Math.min(sitio.y, destino.y) - 22
  return mover(
    destino,
    [
      { translate: `${sitio.x}px ${sitio.y}px`, easing: 'ease-out' },
      { translate: `${(sitio.x + destino.x) / 2}px ${cima}px`, easing: 'ease-in', offset: destino.y < sitio.y ? 0.65 : 0.35 },
      { translate: `${destino.x}px ${destino.y}px` },
    ],
    { duration: 550 + Math.abs(destino.y - sitio.y) * 0.7 }
  )
}

/** Cruza una balda por delante de los libros y vuelve a subirse al mueble */
async function cruzarPorDelante(y: number) {
  const inicio = limitar(entre(0, mueble.clientWidth))
  const fin = limitar(inicio + (inicio < limitar(Infinity) / 2 ? CRUCE : -CRUCE))
  gato.classList.add('delante')
  if (!(await saltar({ x: inicio, y }))) return
  if (!(await andar({ x: fin, y, derecha: fin > inicio }))) return
  if (await saltar({ ...encima(), x: limitar(sitio.x + entre(-90, 90)) })) gato.classList.remove('delante')
}

async function pasear() {
  const baldas = medirBaldas()
  const ocupada = estante.matches(':hover, :focus-within')

  if (sitio.fila !== undefined) {
    const otros = baldas[sitio.fila]?.sitios.filter((s) => Math.abs(s.x - sitio.x) > 40) ?? []
    const otro = Math.random() < 0.55 ? alguno(otros) : undefined
    return otro ? andar(otro) : saltar({ ...encima(), x: limitar(sitio.x + entre(-90, 90)) })
  }

  const suerte = Math.random()
  const balda = alguno(baldas)
  // Por delante solo si nadie está mirando o eligiendo un libro
  if (balda && suerte < 0.25 && !ocupada) return cruzarPorDelante(balda.y)
  const escondite = balda && alguno(balda.sitios)
  if (escondite && suerte < 0.7) return saltar(escondite)
  return andar(encima())
}

function programar() {
  clearTimeout(temporizador)
  if (dormido || quieto.matches || !aLaVista || document.hidden) return
  temporizador = setTimeout(
    async () => {
      const mio = turno
      gato.classList.remove('saluda')
      if (!document.querySelector('dialog[open]')) await pasear()
      if (mio !== turno) return
      gato.classList.add('saluda')
      programar()
    },
    entre(PAUSA_MIN, PAUSA_MAX)
  )
}

/** Vuelve a lo alto del mueble y descarta lo que estuviera haciendo */
function reiniciar() {
  turno++
  animacion?.cancel()
  clearTimeout(temporizador)
  gato.classList.remove('anda', 'delante', 'saluda')
  gato.classList.add('suelto')
  gato.classList.toggle('duerme', dormido)
  poner({ x: limitar(mueble.clientWidth - ANCHO - 16), y: -ALTO })
  boton.hidden = quieto.matches
  boton.textContent = dormido ? 'Despertar al gato' : 'Dejar dormir al gato'
  programar()
}

let librosVisibles = ''

/** Al filtrar cambian los huecos: el gato no debe quedarse flotando ni tapado */
export function recolocarGato() {
  const visibles = [...estante.querySelectorAll<HTMLElement>('.hueco:not([hidden])')].map((h) => h.dataset.slug).join()
  if (visibles === librosVisibles) return
  librosVisibles = visibles
  reiniciar()
}

boton.addEventListener('click', () => {
  dormido = !dormido
  localStorage.setItem(CLAVE, dormido ? '1' : '0')
  reiniciar()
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
  if (!animacion || animacion.playState !== 'running') programar()
}).observe(mueble)
document.addEventListener('visibilitychange', () => {
  if (!animacion || animacion.playState !== 'running') programar()
})
quieto.addEventListener('change', reiniciar)
