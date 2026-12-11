import type { Paginated } from '@goodskart/shared-types';
import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage } from '@/lib/use-api';

/** Server-paginated list: first page on mount and whenever `key` changes, "Load more" appends the next page. */
export function usePaged<R extends Paginated<unknown>>(fetchPage: (page: number) => Promise<R>, key: string) {
  type T = R['items'][number];
  const [items, setItems] = useState<T[]>([]);
  const [last, setLast] = useState<R>();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef(fetchPage);
  ref.current = fetchPage;
  const seq = useRef(0);

  const load = useCallback(async (mode: 'first' | 'refresh') => {
    const my = ++seq.current;
    mode === 'first' ? setLoading(true) : setRefreshing(true);
    setError(null);
    try {
      const r = await ref.current(1);
      if (my !== seq.current) return;
      setItems(r.items);
      setLast(r);
    } catch (e) {
      if (my === seq.current) setError(errorMessage(e));
    } finally {
      if (my === seq.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    void load('first');
  }, [key, load]);

  const hasMore = !!last && last.page * last.pageSize < last.total;
  const loadMore = async () => {
    if (!last || !hasMore || loadingMore) return;
    setLoadingMore(true);
    try {
      const r = await ref.current(last.page + 1);
      setItems((xs) => [...xs, ...r.items]);
      setLast(r);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoadingMore(false);
    }
  };

  return { items, setItems, last, total: last?.total ?? 0, loading, refreshing, loadingMore, error, hasMore, loadMore, refetch: () => load('refresh') };
}
