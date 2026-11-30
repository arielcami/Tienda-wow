import { useCallback, useEffect, useRef, useState } from 'react';

export type Async<T> = { data: T | undefined; error: Error | undefined; loading: boolean; reload: () => Promise<void>; set: (v: T) => void };

/** Carga datos al montar, con recarga manual. Pequeño a propósito: no necesitamos más. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[] = []): Async<T> {
  const [state, setState] = useState<{ data?: T; error?: Error; loading: boolean }>({ loading: true });
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const vivo = useRef(true);

  const reload = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: undefined }));
    try {
      const data = await fnRef.current();
      if (vivo.current) setState({ data, loading: false });
    } catch (error) {
      if (vivo.current) setState((s) => ({ ...s, error: error as Error, loading: false }));
    }
  }, []);

  useEffect(() => {
    vivo.current = true;
    reload();
    return () => { vivo.current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  const set = useCallback((data: T) => setState({ data, loading: false }), []);
  return { data: state.data, error: state.error, loading: state.loading, reload, set };
}

export function useDebounced<T>(value: T, ms = 150) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Estado sincronizado con un parámetro de la URL (?c=Montura), para que los filtros se puedan compartir y sobrevivan a recargar. */
export function useQueryParam(key: string, initial = ''): [string, (v: string) => void] {
  const [value, setValue] = useState(() => new URLSearchParams(location.search).get(key) ?? initial);
  const update = useCallback((v: string) => {
    setValue(v);
    const url = new URL(location.href);
    if (v && v !== initial) url.searchParams.set(key, v);
    else url.searchParams.delete(key);
    history.replaceState(null, '', url);
  }, [key, initial]);
  return [value, update];
}

export function useMedia(query: string) {
  const [match, setMatch] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const on = () => setMatch(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [query]);
  return match;
}
