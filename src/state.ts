import { type Signal, signal } from "./signals.ts"

// État local d'un modèle. Lecture libre, écriture seulement par set ou update.
export interface State<T> {
  readonly value: T
  peek(): T
  set(next: T): void
  update(fn: (prev: T) => T): void
  subscribe(fn: (value: T) => void): () => void
}

export function createState<T>(initial: T): State<T> {
  // Le signal reste privé : seul le contrat ci-dessus est exposé.
  const inner: Signal<T> = signal(initial)
  return {
    get value() {
      return inner.value
    },
    peek: () => inner.peek(),
    set: (next) => {
      inner.value = next
    },
    update: (fn) => {
      inner.value = fn(inner.peek())
    },
    subscribe: (fn) => inner.subscribe(fn),
  }
}
