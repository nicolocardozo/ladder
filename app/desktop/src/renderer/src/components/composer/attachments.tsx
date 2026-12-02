// Images and PDFs attached to the message: reading, limits and previews above the textarea.
import { useState } from 'react'
import { ChevronLeft, ChevronRight, FileText, X } from 'lucide-react'
import type { Attachment } from '@shared/protocol'
import { localeTag, t } from '@shared/i18n'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] as const
export const PDF_TYPE = 'application/pdf'
export const ATTACH_ACCEPT = [...IMAGE_TYPES, PDF_TYPE].join(',')
export const MAX_IMAGES = 5
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024
// Large PDFs don't travel in the agent's message (the host saves them for the agent to read from disk), but they do
// cross the window-host channel in base64 and sit in the queue: the limits keep that reasonable.
export const MAX_PDF_BYTES = 30 * 1024 * 1024
export const MAX_PDF_TOTAL_BYTES = 50 * 1024 * 1024

export const isImageType = (mediaType: string) => (IMAGE_TYPES as readonly string[]).includes(mediaType)
const isAccepted = (mediaType: string) => isImageType(mediaType) || mediaType === PDF_TYPE
const limitOf = (mediaType: string) => (mediaType === PDF_TYPE ? MAX_PDF_BYTES : MAX_IMAGE_BYTES)
const megabytes = (bytes: number) => `${Math.round(bytes / 1024 / 1024)} MB`

// The placeholder text lives in a shared module (the phone gateway uses it too).
export { attachmentPlaceholder, isImagePlaceholder } from '@shared/image-placeholder'

export interface PendingImage {
  id: string
  name: string
  mediaType: string
  size: number
  /** Data URL: used for both the preview and sending. The CSP does not allow blob: in img-src. */
  url: string
}

let counter = 0

const EXTENSION: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'application/pdf': 'pdf' }

function readImage(file: File, name: string, mediaType: string): Promise<PendingImage> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve({ id: `img-${++counter}`, name, mediaType, size: file.size, url: String(reader.result) })
    reader.onerror = () => reject(reader.error ?? new Error('Read failed'))
    reader.readAsDataURL(file)
  })
}

const formatSize = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toLocaleString(localeTag(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`

/** Finder sometimes leaves the type empty for a PDF dropped in: the extension decides then. */
const typeOf = (file: File) => file.type || (/\.pdf$/i.test(file.name) ? PDF_TYPE : '')

const pdfBytes = (list: PendingImage[]) => list.reduce((sum, item) => sum + (item.mediaType === PDF_TYPE ? item.size : 0), 0)
const pdfTotalError = () => t('The PDFs of one message can be {limit} in all.', { limit: megabytes(MAX_PDF_TOTAL_BYTES) })

/**
 * Checks type, size and count, then reads the accepted files. `attached`: what the message already has.
 * `pasted`: pasted images arrive as "image.png" and get a numbered name.
 */
export async function acceptImages(files: File[], attached: PendingImage[], pasted = false): Promise<{ images: PendingImage[]; error: string | null }> {
  const current = attached.length
  const errors: string[] = []
  const valid: File[] = []
  let pdfTotal = pdfBytes(attached)
  for (const file of files) {
    const type = typeOf(file)
    if (!isAccepted(type)) errors.push(t('{name}: only PNG, JPEG, GIF, WebP or PDF.', { name: file.name || t('The file') }))
    else if (file.size > limitOf(type)) errors.push(t('{name} is {size}: the limit is {limit}.', { name: file.name || t('The file'), size: formatSize(file.size), limit: megabytes(limitOf(type)) }))
    else if (type === PDF_TYPE && pdfTotal + file.size > MAX_PDF_TOTAL_BYTES) errors.push(pdfTotalError())
    else {
      if (type === PDF_TYPE) pdfTotal += file.size
      valid.push(file)
    }
  }
  const room = Math.max(0, MAX_IMAGES - current)
  if (valid.length > room) errors.unshift(t('Up to {n} attachments per message.', { n: MAX_IMAGES }))
  const accepted = valid.slice(0, room)
  const images: PendingImage[] = []
  for (const [i, file] of accepted.entries()) {
    const generic = !file.name || (pasted && /^image\.(png|jpe?g|gif|webp)$/i.test(file.name))
    const name = generic ? `${typeOf(file) === PDF_TYPE ? t('document') : t('image')}-${current + i + 1}.${EXTENSION[typeOf(file)] ?? 'png'}` : file.name
    try {
      images.push(await readImage(file, name, typeOf(file)))
    } catch {
      errors.push(t('Unable to read {name}.', { name }))
    }
  }
  const error = errors.length ? errors.slice(0, 2).join(' ') + (errors.length > 2 ? ` (+${errors.length - 2})` : '') : null
  return { images, error }
}

/**
 * Images that arrive already prepared (screenshots from the built-in browser): same limits as pasted files.
 * `current` is the number of images already in the message.
 */
export function acceptAttachments(list: Attachment[], attached: PendingImage[]): { images: PendingImage[]; error: string | null } {
  const current = attached.length
  const images: PendingImage[] = []
  const errors: string[] = []
  for (const item of list) {
    const size = Math.floor((item.data.length * 3) / 4)
    if (!isAccepted(item.mediaType)) errors.push(t('{name}: only PNG, JPEG, GIF, WebP or PDF.', { name: item.name }))
    else if (size > limitOf(item.mediaType)) errors.push(t('{name} is {size}: the limit is {limit}.', { name: item.name, size: formatSize(size), limit: megabytes(limitOf(item.mediaType)) }))
    else if (item.mediaType === PDF_TYPE && pdfBytes([...attached, ...images]) + size > MAX_PDF_TOTAL_BYTES) errors.push(pdfTotalError())
    else if (current + images.length >= MAX_IMAGES) errors.push(t('Up to {n} attachments per message.', { n: MAX_IMAGES }))
    else images.push({ id: `img-${++counter}`, name: item.name, mediaType: item.mediaType, size, url: `data:${item.mediaType};base64,${item.data}` })
  }
  return { images, error: errors[0] ?? null }
}

/** Protocol format: base64 without the data URL prefix. */
export function toAttachment(image: PendingImage): Attachment {
  return { name: image.name, mediaType: image.mediaType, data: image.url.slice(image.url.indexOf(',') + 1) }
}

/**
 * Attachments as compact chips above the text: a small preview (or the PDF icon), the name and a detail (size in pixels
 * for an image, weight for a PDF). An image opens enlarged on click; the × removes it.
 */
export function AttachmentStrip({ images, onRemove }: { images: PendingImage[]; onRemove: (id: string) => void }) {
  const [viewing, setViewing] = useState<string | null>(null)
  // Pixel size, read when the preview loads: the data URL already holds the whole image.
  const [dimensions, setDimensions] = useState<Record<string, string>>({})
  const pictures = images.filter((image) => isImageType(image.mediaType))
  return (
    <>
      <ul aria-label={t('Attachments')} className="flex flex-wrap gap-1.5 px-3 pt-3">
        {images.map((image) => {
          const picture = isImageType(image.mediaType)
          const detail = picture ? dimensions[image.id] : formatSize(image.size)
          const body = (
            <>
              {picture ? (
                <img
                  src={image.url}
                  alt=""
                  draggable={false}
                  onLoad={(event) => {
                    const { naturalWidth: w, naturalHeight: h } = event.currentTarget
                    if (w && h) setDimensions((current) => ({ ...current, [image.id]: `${w}×${h}` }))
                  }}
                  className="size-4 shrink-0 rounded-[3px] object-cover"
                />
              ) : (
                <FileText aria-hidden className="size-3.5 shrink-0 text-muted-foreground" strokeWidth={1.8} />
              )}
              <span className="min-w-0 truncate text-secondary-foreground">{image.name}</span>
              {detail && <span className="shrink-0 text-faint tabular-nums">{detail}</span>}
            </>
          )
          return (
            <li key={image.id} title={`${image.name} · ${formatSize(image.size)}`} className="flex h-7 max-w-[260px] min-w-0 items-center rounded-md border border-input bg-muted/40 text-xs">
              {picture ? (
                <button
                  type="button"
                  aria-label={t('View {name}', { name: image.name })}
                  onClick={() => setViewing(image.id)}
                  className="flex h-full min-w-0 flex-1 cursor-zoom-in items-center gap-1.5 rounded-l-[inherit] pl-1.5 outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset"
                >
                  {body}
                </button>
              ) : (
                <span className="flex min-w-0 flex-1 items-center gap-1.5 pl-2">{body}</span>
              )}
              <button
                type="button"
                aria-label={t('Remove {name}', { name: image.name })}
                onClick={() => onRemove(image.id)}
                className="grid h-full w-6 shrink-0 place-items-center rounded-r-[inherit] text-faint outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset"
              >
                <X className="size-3" strokeWidth={2.2} />
              </button>
            </li>
          )
        })}
      </ul>
      <ImageViewer images={pictures} id={viewing} onChange={setViewing} />
    </>
  )
}

/** An attached image at full size, before sending. With several images the arrows move between them. */
function ImageViewer({ images, id, onChange }: { images: PendingImage[]; id: string | null; onChange: (id: string | null) => void }) {
  const index = images.findIndex((image) => image.id === id)
  const image = index === -1 ? null : images[index]
  const step = (delta: number) => images.length > 1 && index !== -1 && onChange(images[(index + delta + images.length) % images.length].id)
  const arrow = 'grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50'
  return (
    <Dialog open={image !== null} onOpenChange={(open) => !open && onChange(null)}>
      <DialogContent
        className="w-auto max-w-[min(90vw,1200px)] gap-3 p-3 sm:max-w-[min(90vw,1200px)]"
        onKeyDown={(event) => {
          if (event.key === 'ArrowRight') step(1)
          else if (event.key === 'ArrowLeft') step(-1)
        }}
      >
        {image && (
          <>
            <div className="flex min-h-7 min-w-0 items-center gap-2 pr-8">
              {images.length > 1 && (
                <button type="button" aria-label={t('Previous image')} onClick={() => step(-1)} className={arrow}>
                  <ChevronLeft className="size-4" />
                </button>
              )}
              <DialogTitle className="min-w-0 truncate text-sm font-normal">
                {image.name}
                <span className="text-muted-foreground"> · {formatSize(image.size)}</span>
                {images.length > 1 && <span className="text-muted-foreground tabular-nums"> · {t('{n} of {total}', { n: index + 1, total: images.length })}</span>}
              </DialogTitle>
              {images.length > 1 && (
                <button type="button" aria-label={t('Next image')} onClick={() => step(1)} className={arrow}>
                  <ChevronRight className="size-4" />
                </button>
              )}
            </div>
            {/* Sized on the window, not on the dialog: the dialog shrinks around the image. */}
            <img src={image.url} alt={image.name} draggable={false} className="mx-auto block max-h-[78vh] max-w-[calc(90vw-1.5rem)] rounded-md object-contain" />
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
