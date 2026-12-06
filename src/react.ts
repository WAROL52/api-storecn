import { QueryClientProvider } from "@tanstack/react-query"
import {
  type Context,
  createContext,
  createElement,
  type ReactElement,
  type ReactNode,
  useCallback,
  useContext,
  useSyncExternalStore,
} from "react"
import type { State } from "./state.ts"
import { queryClientOf } from "./store.ts"

function provideStore<S extends object>(
  context: Context<S | null>,
  store: S,
  children: ReactNode,
): ReactElement {
  return createElement(
    context.Provider,
    { value: store },
    createElement(QueryClientProvider, { client: queryClientOf(store) }, children),
  )
}

function useProvidedStore<S extends object>(context: Context<S | null>): S {
  const store = useContext(context)
  if (store === null) {
    throw new Error("api-storecn: useStore must be called under StoreProvider")
  }
  return store
}

const StoreContext = createContext<object | null>(null)

export interface StoreProviderProps<S extends object> {
  readonly store: S
  readonly children?: ReactNode
}

// Fournit le store et son QueryClient aux composants enfants.
export function StoreProvider<S extends object>({ store, children }: StoreProviderProps<S>) {
  return provideStore(StoreContext, store, children)
}

// Le type du store est donné par l'appelant : useStore<typeof store>().
export function useStore<S extends object>(): S {
  // Le type n'est pas connu de React : c'est l'appelant qui le fixe.
  return useProvidedStore(StoreContext) as S
}

export interface StoreContext<S extends object> {
  // Sans prop store, c'est le store passé à createStoreContext qui est fourni.
  readonly StoreProvider: (props: {
    readonly store?: S
    readonly children?: ReactNode
  }) => ReactElement
  // Le type vient de createStoreContext : aucun générique à écrire.
  readonly useStore: () => S
}

// Crée un provider et un hook liés au type du store. Chaque appel a son propre contexte.
export function createStoreContext<S extends object>(defaultStore: S): StoreContext<S> {
  const Context = createContext<S | null>(null)

  function StoreProvider({
    store = defaultStore,
    children,
  }: {
    readonly store?: S
    readonly children?: ReactNode
  }) {
    return provideStore(Context, store, children)
  }

  function useStore(): S {
    return useProvidedStore(Context)
  }

  return { StoreProvider, useStore }
}

// Valeur d'un état, mise à jour quand il change. Rendu serveur : valeur initiale.
export function useSignalValue<T>(state: State<T>): T {
  const subscribe = useCallback((onChange: () => void) => state.subscribe(onChange), [state])
  const getSnapshot = useCallback(() => state.peek(), [state])
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}
