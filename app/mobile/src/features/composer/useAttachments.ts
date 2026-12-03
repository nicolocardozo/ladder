// Composer attachments: take a photo, pick from the library, paste, or pick a PDF from Files. Each image is resized and
// compressed on the phone (JPEG under the byte cap) before it is sent; a PDF can't be shrunk, so it goes as it is or not at all.
// State local to the composer: the thumbnails sit above the field.
import * as Clipboard from 'expo-clipboard'
import * as DocumentPicker from 'expo-document-picker'
import { File } from 'expo-file-system'
import * as ImageManipulator from 'expo-image-manipulator'
import * as ImagePicker from 'expo-image-picker'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Linking } from 'react-native'
import { t } from '@shared/i18n'
import { REMOTE_MAX_ATTACHMENT_BYTES, REMOTE_MAX_ATTACHMENTS_TOTAL } from '@shared/protocol'
import { attachmentName, base64Bytes, encodeUnderLimit, fitSize, longEdgeFor, remainingSlots, MAX_ATTACHMENTS, type PickedAsset } from '@/lib/attachments'

export interface Draft {
  id: string
  name: string
  /** Thumbnail (local file). */
  uri: string
  base64: string | null
  bytes: number
  status: 'processing' | 'ready'
  /** Photos always leave as JPEG; documents keep their own type. */
  mediaType: 'image/jpeg' | 'application/pdf'
}

export type AttachSource = 'camera' | 'library' | 'clipboard' | 'file'

/** Base64 of "%PDF-": what the Mac checks too. */
const PDF_MAGIC = 'JVBERi0'
const mb = (bytes: number) => Math.round((bytes / (1024 * 1024)) * 10) / 10

let counter = 0
const nextId = (): string => `att-${Date.now().toString(36)}-${(counter++).toString(36)}`

/** Shrinks and compresses an image as JPEG under the cap; throws if it can't. */
async function compress(uri: string, asset: PickedAsset): Promise<{ uri: string; base64: string; bytes: number }> {
  const target = fitSize(asset.width, asset.height, longEdgeFor(asset))
  let last = uri
  const enc = await encodeUnderLimit(async (quality, scale) => {
    const w = Math.max(1, Math.round(target.width * scale))
    const ctx = ImageManipulator.ImageManipulator.manipulate(uri)
    // The long side decides: the other follows the proportions.
    ctx.resize(target.width >= target.height ? { width: w } : { height: Math.max(1, Math.round(target.height * scale)) })
    const ref = await ctx.renderAsync()
    const out = await ref.saveAsync({ format: ImageManipulator.SaveFormat.JPEG, compress: quality, base64: true })
    last = out.uri
    if (!out.base64) throw new Error('unreadable')
    return out.base64
  })
  return { uri: last, ...enc }
}

export function useAttachments() {
  const [items, setItems] = useState<Draft[]>([])
  const [error, setError] = useState<string | null>(null)
  // The ids present (also inside async functions): the real count lives here, the state arrives later. An id is removed only once.
  const ids = useRef(new Set<string>())
  const alive = useRef(true)
  // Sizes of what is already attached, also of items still being added (the state arrives later).
  const sizes = useRef(new Map<string, number>())
  useEffect(() => () => void (alive.current = false), [])

  const patch = useCallback((id: string, next: Partial<Draft> | null) => {
    if (!alive.current) return
    setItems((list) => (next ? list.map((d) => (d.id === id ? { ...d, ...next } : d)) : list.filter((d) => d.id !== id)))
  }, [])

  const addAsset = useCallback(
    async (asset: { uri: string; width?: number; height?: number; mimeType?: string | null; fileName?: string | null }) => {
      if (ids.current.size >= MAX_ATTACHMENTS) return
      const id = nextId()
      ids.current.add(id)
      const name = attachmentName(asset.fileName, id.slice(-5))
      setItems((list) => [...list, { id, name, uri: asset.uri, base64: null, bytes: 0, status: 'processing', mediaType: 'image/jpeg' }])
      try {
        const done = await compress(asset.uri, { width: asset.width ?? 0, height: asset.height ?? 0, mimeType: asset.mimeType, fileName: asset.fileName })
        sizes.current.set(id, done.bytes)
        patch(id, { uri: done.uri, base64: done.base64, bytes: done.bytes, status: 'ready' })
      } catch (e) {
        ids.current.delete(id)
        patch(id, null)
        if (alive.current) setError(e instanceof Error && e.message === 'too-big' ? t('That image is too large to send, even after shrinking it.') : t('Could not read that image.'))
      }
    },
    [patch]
  )

  const addPdf = useCallback(
    async (asset: DocumentPicker.DocumentPickerAsset) => {
      if (ids.current.size >= MAX_ATTACHMENTS) return
      const file = new File(asset.uri)
      const size = asset.size ?? file.size
      if (size > REMOTE_MAX_ATTACHMENT_BYTES) return setError(t('{name} is larger than {mb} MB, the most a PDF can be.', { name: asset.name, mb: mb(REMOTE_MAX_ATTACHMENT_BYTES) }))
      const used = [...sizes.current.values()].reduce((a, b) => a + b, 0)
      if (used + size > REMOTE_MAX_ATTACHMENTS_TOTAL) return setError(t('Attachments can be {mb} MB in all: {name} does not fit.', { name: asset.name, mb: mb(REMOTE_MAX_ATTACHMENTS_TOTAL) }))
      const id = nextId()
      ids.current.add(id)
      sizes.current.set(id, size)
      setItems((list) => [...list, { id, name: asset.name, uri: asset.uri, base64: null, bytes: size, status: 'processing', mediaType: 'application/pdf' }])
      try {
        const base64 = await file.base64()
        if (!base64.startsWith(PDF_MAGIC)) throw new Error('not-pdf')
        const bytes = base64Bytes(base64)
        sizes.current.set(id, bytes)
        patch(id, { base64, bytes, status: 'ready' })
      } catch {
        ids.current.delete(id)
        sizes.current.delete(id)
        patch(id, null)
        if (alive.current) setError(t('Could not read {name} as a PDF.', { name: asset.name }))
      }
    },
    [patch]
  )

  /** Development only (driver): a local file as if picked from the library; the dimensions are read by the manipulator. */
  const addUri = useCallback(
    async (uri: string) => {
      const ref = await ImageManipulator.ImageManipulator.manipulate(uri).renderAsync()
      await addAsset({ uri, width: ref.width, height: ref.height, fileName: uri.split('/').pop() })
    },
    [addAsset]
  )

  const remove = useCallback((id: string) => {
    ids.current.delete(id)
    sizes.current.delete(id)
    setItems((list) => list.filter((d) => d.id !== id))
    setError(null)
  }, [])

  const clear = useCallback(() => {
    ids.current.clear()
    sizes.current.clear()
    setItems([])
    setError(null)
  }, [])

  const pick = useCallback(
    async (source: AttachSource) => {
      setError(null)
      const slots = remainingSlots(ids.current.size)
      if (slots === 0) return setError(t('You can attach up to {n} files.', { n: MAX_ATTACHMENTS }))
      try {
        if (source === 'camera') {
          let perm = await ImagePicker.getCameraPermissionsAsync()
          if (!perm.granted && perm.canAskAgain) perm = await ImagePicker.requestCameraPermissionsAsync()
          if (!perm.granted) return setError(t('Allow the camera in Settings to take a photo.'))
          const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 })
          if (!res.canceled) for (const a of res.assets.slice(0, slots)) await addAsset(a)
        } else if (source === 'library') {
          // PHPicker (iOS) and the Android photo picker don't ask for a permission: the app only sees what is chosen.
          const res = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            allowsMultipleSelection: slots > 1,
            selectionLimit: slots,
            orderedSelection: true,
            quality: 1,
            // "Compatible": HEIC → JPEG, so the manipulator reads any photo.
            preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible
          })
          if (!res.canceled) await Promise.all(res.assets.slice(0, slots).map((a) => addAsset(a)))
        } else if (source === 'file') {
          // The document picker shows Files (iCloud Drive, On My iPhone, other apps' providers); only PDFs can be chosen.
          const res = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', multiple: slots > 1, copyToCacheDirectory: true })
          if (!res.canceled) for (const a of res.assets.slice(0, slots)) await addPdf(a)
        } else {
          if (!(await Clipboard.hasImageAsync())) return setError(t('There is no image on the clipboard.'))
          const img = await Clipboard.getImageAsync({ format: 'png' })
          if (!img) return setError(t('There is no image on the clipboard.'))
          // The clipboard gives a PNG (often a screenshot): the long side is 1280.
          await addAsset({ uri: img.data, width: img.size.width, height: img.size.height, mimeType: 'image/png' })
        }
      } catch {
        setError(source === 'file' ? t('Could not open Files.') : t('Could not read that image.'))
      }
    },
    [addAsset, addPdf]
  )

  const ready = items.filter((d): d is Draft & { base64: string } => d.status === 'ready' && !!d.base64)
  return { items, ready, busy: items.some((d) => d.status === 'processing'), error, clearError: () => setError(null), pick, addUri, remove, clear, count: items.length, openSettings: () => void Linking.openSettings() }
}
