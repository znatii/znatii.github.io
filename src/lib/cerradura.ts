// Solo para el build: aquí se leen los secrets. No importar desde código de cliente.
import { cifrar, type Sobre } from '~/scripts/libros/cifrado'

export const USUARIO = 'Mel'
const MINIMO = 16

/** Cifra el token del repo de datos con la contraseña de Mel. Sin secrets, el login queda desactivado. */
export async function crearSobre(): Promise<Sobre | undefined> {
  const contrasena = import.meta.env.LIBROS_PASSWORD ?? process.env.LIBROS_PASSWORD
  const token = import.meta.env.LIBROS_TOKEN ?? process.env.LIBROS_TOKEN
  const repo = import.meta.env.LIBROS_REPO ?? process.env.LIBROS_REPO

  if (!contrasena || !token || !repo) {
    console.warn('\n::warning::Librería sin login: faltan LIBROS_PASSWORD, LIBROS_TOKEN o LIBROS_REPO.')
    return undefined
  }
  // El sobre es público y se puede atacar sin límite de intentos: una contraseña corta equivale a publicar el token
  if (contrasena.length < MINIMO) {
    console.warn(`\n::warning::Librería sin login: LIBROS_PASSWORD debe tener al menos ${MINIMO} caracteres.`)
    return undefined
  }
  return cifrar(USUARIO, contrasena, { token, repo })
}
