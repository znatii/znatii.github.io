import type { Credenciales } from './cifrado'
import { datosVacios, fusionar, type Datos } from './datos'

const RUTA_DATOS = 'datos/mel.json'
const CLAVE_LOCAL = 'libreria:datos'
const ESPERA_MS = 2500

export type EstadoGuardado = 'guardado' | 'guardando' | 'sin-conexion'

export class SesionCaducada extends Error {}

function codificar(texto: string): string {
  const bytes = new TextEncoder().encode(texto)
  let binario = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binario)
}

const decodificar = (base64: string) => new TextDecoder().decode(Uint8Array.from(atob(base64.replace(/\s/g, '')), (c) => c.charCodeAt(0)))

/** Copia local inmediata más sincronización con el repo privado de GitHub */
export class Almacen {
  datos: Datos = datosVacios()
  private sucio = false
  private version = 0
  private temporizador?: ReturnType<typeof setTimeout>
  private enCurso?: Promise<void>

  constructor(
    private credenciales: Credenciales,
    private avisar: (estado: EstadoGuardado) => void,
    private alCaducar: () => void
  ) {
    try {
      const local = JSON.parse(localStorage.getItem(CLAVE_LOCAL) ?? 'null')
      if (local) {
        this.datos = fusionar(datosVacios(), local.datos)
        this.sucio = local.sucio
      }
    } catch {
      // Copia local ilegible: se recupera la del repo
    }
  }

  private async pedir(ruta: string, init: RequestInit = {}, formato = 'application/vnd.github+json'): Promise<Response> {
    const url = `https://api.github.com/repos/${this.credenciales.repo}/contents/${ruta.split('/').map(encodeURIComponent).join('/')}`
    const respuesta = await fetch(url, {
      ...init,
      cache: 'no-store',
      headers: { 'Accept': formato, 'Authorization': `Bearer ${this.credenciales.token}`, 'X-GitHub-Api-Version': '2022-11-28' },
    })
    if (respuesta.status === 401) throw new SesionCaducada()
    return respuesta
  }

  private guardarLocal() {
    try {
      localStorage.setItem(CLAVE_LOCAL, JSON.stringify({ datos: this.datos, sucio: this.sucio }))
    } catch {
      // Sin espacio local: la copia del repo sigue funcionando
    }
  }

  /** Aplica un cambio, lo guarda en el navegador y programa la subida */
  cambiar(edicion: (datos: Datos) => void) {
    edicion(this.datos)
    this.version++
    this.sucio = true
    this.guardarLocal()
    this.avisar('guardando')
    clearTimeout(this.temporizador)
    this.temporizador = setTimeout(() => void this.sincronizar(), ESPERA_MS)
  }

  get pendiente() {
    return this.sucio
  }

  async sincronizar(): Promise<void> {
    clearTimeout(this.temporizador)
    if (this.enCurso) {
      await this.enCurso
      if (!this.sucio) return
    }
    this.enCurso ??= this.subir().finally(() => (this.enCurso = undefined))
    return this.enCurso
  }

  private async subir(): Promise<void> {
    this.avisar('guardando')
    try {
      for (let intento = 0; intento < 4; intento++) {
        const actual = await this.pedir(RUTA_DATOS)
        if (!actual.ok && actual.status !== 404) throw new Error(`GitHub respondió ${actual.status}`)

        let sha: string | undefined
        if (actual.ok) {
          const archivo = (await actual.json()) as { sha: string; content: string; encoding: string }
          sha = archivo.sha
          // Por encima de 1 MB la API no incluye el contenido en el JSON
          const texto =
            archivo.encoding === 'base64'
              ? decodificar(archivo.content)
              : await this.pedir(RUTA_DATOS, {}, 'application/vnd.github.raw+json').then((r) => {
                  if (!r.ok) throw new Error(`GitHub respondió ${r.status}`)
                  return r.text()
                })
          this.datos = fusionar(this.datos, JSON.parse(texto) as Datos)
          this.guardarLocal()
        }
        if (!this.sucio) break

        const version = this.version
        const respuesta = await this.pedir(RUTA_DATOS, {
          method: 'PUT',
          body: JSON.stringify({
            message: 'Actualiza la libreta de Mel',
            content: codificar(JSON.stringify(this.datos, null, 1)),
            sha,
          }),
        })
        // Otro dispositivo guardó entre la lectura y la escritura: se vuelve a fusionar
        if (respuesta.status === 409 || respuesta.status === 422) continue
        if (!respuesta.ok) throw new Error(`GitHub respondió ${respuesta.status}`)

        if (version === this.version) {
          this.sucio = false
          this.guardarLocal()
          break
        }
      }
      this.avisar(this.sucio ? 'sin-conexion' : 'guardado')
    } catch (error) {
      this.avisar('sin-conexion')
      if (error instanceof SesionCaducada) this.alCaducar()
      else console.error('No se pudo sincronizar la librería', error)
    }
  }

  async descargar(archivo: string): Promise<Blob> {
    const respuesta = await this.pedir(`libros/${archivo}`, {}, 'application/vnd.github.raw+json')
    if (!respuesta.ok) throw new Error(`GitHub respondió ${respuesta.status}`)
    return new Blob([await respuesta.arrayBuffer()], { type: 'application/epub+zip' })
  }

  olvidar() {
    clearTimeout(this.temporizador)
    localStorage.removeItem(CLAVE_LOCAL)
  }
}
