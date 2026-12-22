import type { APIRoute, GetStaticPaths } from 'astro'
import sharp from 'sharp'
import { getLibros, type Libro } from '~/lib/epub'

export const getStaticPaths = (() =>
  getLibros()
    .filter((libro) => libro.cover)
    .map((libro) => ({ params: { slug: libro.slug }, props: { cover: libro.cover! } }))) satisfies GetStaticPaths

export const GET: APIRoute = async ({ props }) => {
  const { cover } = props as { cover: NonNullable<Libro['cover']> }
  const image = await sharp(cover.data).resize({ width: 480, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer()
  return new Response(new Uint8Array(image), { headers: { 'Content-Type': 'image/webp' } })
}
