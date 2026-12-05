// Access from the phone in packaged builds. The hosted relay is live and the Mac app must offer pairing before the
// phone app can pass store review, which pairs against the released Mac app. Development builds always have it.
export const PHONE_ACCESS_RELEASED = true

export function phoneAccessAllowed(packaged: boolean): boolean {
  return PHONE_ACCESS_RELEASED || !packaged
}
