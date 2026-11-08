/** Tiny typed event emitter. A throwing listener is logged and never breaks the others. */

export type Unsubscribe = () => void
export type Listener<T> = (value: T) => void

export interface Emitter<T> {
  on(listener: Listener<T>): Unsubscribe
  emit(value: T): void
  clear(): void
  readonly size: number
}

export function createEmitter<T>(label = 'vision'): Emitter<T> {
  const listeners = new Set<Listener<T>>()
  return {
    on(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    emit(value) {
      for (const listener of [...listeners]) {
        try {
          listener(value)
        } catch (err) {
          console.error(`[${label}] listener failed`, err)
        }
      }
    },
    clear() {
      listeners.clear()
    },
    get size() {
      return listeners.size
    },
  }
}
