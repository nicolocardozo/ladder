// Chat items as the renderer keeps them, per session.
import type { ChatItem } from '@shared/protocol'

export interface ItemsState {
  items: Record<string, ChatItem[]>
  /**
   * Sessions whose full history arrived (a `session.items` with replace: true). The host sends live items of every
   * session to every window, so a session never opened here can hold a partial list (an overlap notice, a message
   * from the phone): having items does not mean having the history.
   */
  itemsLoaded: Record<string, true>
}

export function applySessionItems(state: ItemsState, event: { sessionId: string; items: ChatItem[]; replace: boolean }): ItemsState {
  if (event.replace) {
    return {
      items: { ...state.items, [event.sessionId]: [...event.items].sort((a, b) => a.seq - b.seq) },
      itemsLoaded: state.itemsLoaded[event.sessionId] ? state.itemsLoaded : { ...state.itemsLoaded, [event.sessionId]: true }
    }
  }
  return { items: { ...state.items, [event.sessionId]: mergeItems(state.items[event.sessionId], event.items) }, itemsLoaded: state.itemsLoaded }
}

export function mergeItems(current: ChatItem[] | undefined, incoming: ChatItem[]): ChatItem[] {
  if (!current || current.length === 0) return [...incoming].sort((a, b) => a.seq - b.seq)
  const byId = new Map(current.map((item) => [item.id, item]))
  let appended = false
  for (const item of incoming) {
    if (!byId.has(item.id)) appended = true
    byId.set(item.id, item)
  }
  const merged = [...byId.values()]
  return appended ? merged.sort((a, b) => a.seq - b.seq) : merged
}
