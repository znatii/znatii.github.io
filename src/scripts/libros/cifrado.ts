// Compartido entre el build (cifra) y el navegador (descifra)

export type Sobre = { iteraciones: number; sal: string; iv: string; datos: string }
export type Credenciales = { token: string; repo: string }

export const ITERACIONES = 1_000_000

const aBase64 = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))
const deBase64 = (texto: string) => Uint8Array.from(atob(texto), (c) => c.charCodeAt(0))

async function derivarClave(usuario: string, contrasena: string, sal: Uint8Array<ArrayBuffer>, iteraciones: number) {
  const material = `${usuario.trim().toLowerCase()}\0${contrasena.normalize('NFC')}`
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(material), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iteraciones },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

export async function cifrar(usuario: string, contrasena: string, credenciales: Credenciales): Promise<Sobre> {
  const sal = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const clave = await derivarClave(usuario, contrasena, sal, ITERACIONES)
  const datos = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, clave, new TextEncoder().encode(JSON.stringify(credenciales)))
  return { iteraciones: ITERACIONES, sal: aBase64(sal), iv: aBase64(iv), datos: aBase64(new Uint8Array(datos)) }
}

/** Devuelve las credenciales, o undefined si el usuario o la contraseña no son correctos */
export async function descifrar(sobre: Sobre, usuario: string, contrasena: string): Promise<Credenciales | undefined> {
  const clave = await derivarClave(usuario, contrasena, deBase64(sobre.sal), sobre.iteraciones)
  try {
    const plano = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deBase64(sobre.iv) }, clave, deBase64(sobre.datos))
    return JSON.parse(new TextDecoder().decode(plano)) as Credenciales
  } catch {
    return undefined
  }
}
