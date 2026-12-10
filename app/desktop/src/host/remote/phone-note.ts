// Note added to what the agent reads when the user writes from the phone app.
// Relative imports (no @shared alias): the file is tested in-process with `node --test`.
import { getLocale, type Locale } from '../../shared/i18n.ts'

/**
 * The note goes into the agent's input only: the 'user' row in the chat keeps the text as typed, so neither the Mac nor
 * the phone shows it. Its last sentence keeps the agent from carrying the phone style over to later messages from the Mac,
 * which carry no note at all.
 */
const PHONE_NOTE: Record<Locale, string> = {
  en: `<ladder-context>
This message was sent from the Ladder phone app: the user is away from the Mac and will read your reply on a phone. Keep the reply short and easy to read on a small screen. Do not make opening a file in an editor or running a command in a terminal the only way forward: do it yourself if you can, otherwise say what is needed. Put anything meant to be copied (a prompt, a command, a snippet) in a fenced code block of its own. Messages without this note come from the Mac.
</ladder-context>`,
  it: `<ladder-context>
Questo messaggio arriva dall’app Ladder sul telefono: l’utente non è al Mac e leggerà la risposta sul telefono. Tieni la risposta breve e facile da leggere su uno schermo piccolo. Non lasciare come unica strada aprire un file in un editor o lanciare un comando nel terminale: fallo tu se puoi, altrimenti spiega cosa serve. Metti tutto quello che va copiato (un prompt, un comando, uno snippet) in un blocco di codice a sé. I messaggi senza questa nota arrivano dal Mac.
</ladder-context>`
}

export function phoneNote(locale: Locale = getLocale()): string {
  return PHONE_NOTE[locale] ?? PHONE_NOTE.en
}

/**
 * Text to hand the agent for a user message. From the phone the note follows the user's words; from the Mac the text is
 * unchanged. A message starting with "/" is left alone: agents read it as a command and the note would become its arguments.
 */
export function agentText(text: string, via: 'phone' | undefined, locale: Locale = getLocale()): string {
  if (via !== 'phone' || text.trimStart().startsWith('/')) return text
  return text.trim() ? `${text}\n\n${phoneNote(locale)}` : phoneNote(locale)
}
