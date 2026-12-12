import { useEffect, useState } from 'react';
import { ApiError, get } from './api';

export interface Loaded<T> { data: T | null; error: ApiError | null; loading: boolean }

/** Fetches a path whenever it changes and cancels the old request. */
export function useApi<T>(path: string | null): Loaded<T> {
  const [state, setState] = useState<Loaded<T>>({ data: null, error: null, loading: path !== null });
  useEffect(() => {
    if (path === null) return;
    const controller = new AbortController();
    setState({ data: null, error: null, loading: true });
    get<T>(path, controller.signal)
      .then((data) => setState({ data, error: null, loading: false }))
      .catch((e: unknown) => {
        if (controller.signal.aborted) return;
        setState({ data: null, loading: false, error: e instanceof ApiError ? e : new ApiError(0, 'You seem to be offline. Please try again.') });
      });
    return () => controller.abort();
  }, [path]);
  return state;
}

export function useTitle(title: string): void {
  useEffect(() => { document.title = title; }, [title]);
}
