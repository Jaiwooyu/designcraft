import { useEffect, useState } from 'react';
import { useApi } from '@/hooks/useApi';

export function useBlob(path: string | undefined) {
  const api = useApi();
  const [state, setState] = useState<{ url?: string; error?: string }>({});
  useEffect(() => {
    setState({});
    if (!path) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    api
      .response(path, { signal: controller.signal })
      .then((r) => r.blob())
      .then((blob) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setState({ url: objectUrl });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setState({ error: String(error.message) });
      });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [path, api]);
  return state;
}
