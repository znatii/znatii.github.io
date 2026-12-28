import { recolocarGato } from './gato'

// La página repite el paso de aplicar() en un script del <head> para que el tema no parpadee al cargar
const CLAVE = 'libreria:ajustes'
const INICIALES: Record<string, string> = {
  tema: 'auto',
  mueble: 'tema',
  color: '#4a7c8c',
  madera: 'tema',
  ambiente: 'tema',
  libros: 'medianos',
  letra: 'casa',
  texto: 'normal',
  lamparas: 'si',
  atrezo: 'si',
  gatos: 'si',
}

const formulario = document.getElementById('formulario-ajustes') as HTMLFormElement
const campos = [...formulario.querySelectorAll<HTMLInputElement>('input')]

function leer(): Record<string, string> {
  try {
    return { ...INICIALES, ...JSON.parse(localStorage.getItem(CLAVE) ?? '{}') }
  } catch {
    return INICIALES
  }
}

function rellenar(ajustes: Record<string, string>) {
  for (const campo of campos) {
    if (campo.type === 'color') campo.value = ajustes[campo.name]
    else campo.checked = campo.value === ajustes[campo.name]
  }
}

function aplicar(ajustes: Record<string, string>) {
  const raiz = document.documentElement
  const antes = `${raiz.dataset.libros} ${raiz.dataset.texto}`
  Object.assign(raiz.dataset, ajustes)
  raiz.style.setProperty('--mueble-elegido', ajustes.mueble === 'propio' ? ajustes.color : ajustes.mueble)
  // Otro tamaño mueve las baldas bajo las patas de Drako
  if (antes !== `${raiz.dataset.libros} ${raiz.dataset.texto}`) recolocarGato(true)
}

formulario.addEventListener('input', (evento) => {
  const campo = evento.target as HTMLInputElement
  if (campo.type === 'color') formulario.querySelector<HTMLInputElement>('[name="mueble"][value="propio"]')!.checked = true
  const datos = new FormData(formulario)
  const ajustes = Object.fromEntries(Object.keys(INICIALES).map((nombre) => [nombre, String(datos.get(nombre) ?? 'no')]))
  aplicar(ajustes)
  try {
    localStorage.setItem(CLAVE, JSON.stringify(ajustes))
  } catch {
    // Sin espacio local: el cambio dura lo que la página abierta
  }
})

document.getElementById('restablecer-ajustes')!.addEventListener('click', () => {
  localStorage.removeItem(CLAVE)
  rellenar(INICIALES)
  aplicar(INICIALES)
})

document.getElementById('abrir-ajustes')!.addEventListener('click', () => {
  rellenar(leer())
  ;(document.getElementById('ajustes') as HTMLDialogElement).showModal()
})
