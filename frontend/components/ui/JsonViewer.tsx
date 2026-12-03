import { useEffect, useState } from 'react';
import { useApi } from '@/hooks/useApi';
import { Modal } from '@/components/ui/Modal';

export function JsonViewer({
  title,
  path,
  close,
}: {
  title: string;
  path: string;
  close: () => void;
}) {
  const api = useApi();
  const [content, setContent] = useState('불러오는 중…');
  useEffect(() => {
    const c = new AbortController();
    api
      .get(path, c.signal)
      .then((value) => setContent(JSON.stringify(value, null, 2).slice(0, 60_000)))
      .catch((e) => {
        if (!c.signal.aborted) setContent(e.message);
      });
    return () => c.abort();
  }, [api, path]);
  return (
    <Modal
      title={title}
      description="분석 관찰과 미확정 관계를 원본 데이터로 확인합니다. 긴 결과는 다운로드해 확인하세요."
      close={close}
      wide
    >
      <pre className="json-view">{content}</pre>
    </Modal>
  );
}
