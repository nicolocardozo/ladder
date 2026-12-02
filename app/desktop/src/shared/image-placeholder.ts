// Text sent when the message has only images: the agent (Claude API) rejects an empty text block, so the host always wants a text.
// Pure module: used by the window (composer and chat), the remote gateway (messages from the phone) and the phone app (to hide it in the message).
import { t } from './i18n.ts'

export const imagePlaceholder = (count: number): string => (count === 1 ? t('(image attached)') : t('(images attached)'))

/** Like imagePlaceholder, but with a PDF among the attachments it speaks of files. */
export const attachmentPlaceholder = (mediaTypes: string[]): string =>
  mediaTypes.every((type) => type.startsWith('image/')) ? imagePlaceholder(mediaTypes.length) : mediaTypes.length === 1 ? t('(file attached)') : t('(files attached)')

// It is recognized in every language: messages already sent stay in the language they were written in.
const IMAGE_PLACEHOLDERS = new Set(['(image attached)', '(images attached)', '(immagine allegata)', '(immagini allegate)', '(file attached)', '(files attached)', '(file allegato)', '(file allegati)'])
export const isImagePlaceholder = (text: string): boolean => IMAGE_PLACEHOLDERS.has(text)
