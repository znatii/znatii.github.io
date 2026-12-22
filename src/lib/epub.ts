import fs from 'node:fs'
import path from 'node:path'
import { inflateRawSync } from 'node:zlib'

export const LIBROS_DIR = path.join(process.cwd(), 'public', 'libros')

export type Libro = {
  slug: string
  file: string
  title: string
  author?: string
  size: number
  cover?: { data: Buffer; mediaType: string }
}

// Lector mínimo de ZIP: un EPUB es un ZIP con XML dentro
function readZip(buf: Buffer): Map<string, () => Buffer> {
  const entries = new Map<string, () => Buffer>()
  let eocd = buf.length - 22
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--
  if (eocd < 0) return entries

  const count = buf.readUInt16LE(eocd + 10)
  let p = buf.readUInt32LE(eocd + 16)
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10)
    const compressedSize = buf.readUInt32LE(p + 20)
    const nameLen = buf.readUInt16LE(p + 28)
    const extraLen = buf.readUInt16LE(p + 30)
    const commentLen = buf.readUInt16LE(p + 32)
    const localOffset = buf.readUInt32LE(p + 42)
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen)

    entries.set(name, () => {
      const start = localOffset + 30 + buf.readUInt16LE(localOffset + 26) + buf.readUInt16LE(localOffset + 28)
      const raw = buf.subarray(start, start + compressedSize)
      return method === 8 ? inflateRawSync(raw) : Buffer.from(raw)
    })
    p += 46 + nameLen + extraLen + commentLen
  }
  return entries
}

function decodeXml(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .trim()
}

function attr(tag: string, name: string): string | undefined {
  return tag.match(new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, 'i'))?.[1]
}

function titleFromFile(file: string): string {
  return file.replace(/\.epub$/i, '').replace(/[-_]+/g, ' ')
}

function readMetadata(buf: Buffer): Pick<Libro, 'title' | 'author' | 'cover'> | undefined {
  const zip = readZip(buf)
  const container = zip.get('META-INF/container.xml')?.().toString('utf8')
  const opfPath = container && attr(container.match(/<rootfile\b[^>]*>/i)?.[0] ?? '', 'full-path')
  const opf = opfPath && zip.get(opfPath)?.().toString('utf8')
  if (!opfPath || !opf) return undefined

  const dc = (name: string) => {
    const value = opf.match(new RegExp(`<dc:${name}\\b[^>]*>([\\s\\S]*?)</dc:${name}>`, 'i'))?.[1]
    return value ? decodeXml(value) : undefined
  }

  // Portada: EPUB 3 (properties="cover-image"), EPUB 2 (<meta name="cover">) o un item llamado "cover"
  const items = opf.match(/<item\b[^>]*>/gi) ?? []
  const isImage = (item: string) => attr(item, 'media-type')?.startsWith('image/')
  const coverId = attr(opf.match(/<meta\b[^>]*name=["']cover["'][^>]*>/i)?.[0] ?? '', 'content')
  const coverItem =
    items.find((item) => attr(item, 'properties')?.split(/\s+/).includes('cover-image')) ??
    items.find((item) => coverId && attr(item, 'id') === coverId && isImage(item)) ??
    items.find((item) => isImage(item) && /cover/i.test(`${attr(item, 'id')} ${attr(item, 'href')}`))

  let cover: Libro['cover']
  const href = coverItem && attr(coverItem, 'href')
  if (coverItem && href) {
    const coverPath = path.posix.normalize(path.posix.join(path.posix.dirname(opfPath), decodeURIComponent(href)))
    const data = zip.get(coverPath)?.()
    if (data) cover = { data, mediaType: attr(coverItem, 'media-type')! }
  }

  return { title: dc('title') ?? '', author: dc('creator'), cover }
}

export function getLibros(): Libro[] {
  if (!fs.existsSync(LIBROS_DIR)) return []

  return fs
    .readdirSync(LIBROS_DIR)
    .filter((file) => file.toLowerCase().endsWith('.epub'))
    .map((file) => {
      const buf = fs.readFileSync(path.join(LIBROS_DIR, file))
      let meta: ReturnType<typeof readMetadata>
      try {
        meta = readMetadata(buf)
      } catch {
        // Si el EPUB no se puede leer, se muestra igualmente con el nombre del archivo
      }
      return {
        slug: file
          .replace(/\.epub$/i, '')
          .normalize('NFD')
          .replace(/[̀-ͯ]/g, '')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, ''),
        file,
        title: meta?.title || titleFromFile(file),
        author: meta?.author,
        size: buf.length,
        cover: meta?.cover,
      }
    })
    .sort((a, b) => a.title.localeCompare(b.title, 'es'))
}
