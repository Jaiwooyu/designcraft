import { useEffect, useState } from 'react';
import { useApi } from '@/hooks/useApi';
import type { Schema } from '@/types/editorial';

export function useNasSession() {
  const api = useApi();
  const [connected, setConnected] = useState(false);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setChecking(true);
    setError('');
    void api
      .get<Schema['NasSessionState']>('/api/nas/session', controller.signal)
      .then((state) => {
        if (!controller.signal.aborted) setConnected(state.connected);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setConnected(false);
          setError('NAS 연결 상태를 확인하지 못했습니다.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setChecking(false);
      });
    return () => controller.abort();
  }, [api]);

  return { connected, checking, error, setConnected };
}
