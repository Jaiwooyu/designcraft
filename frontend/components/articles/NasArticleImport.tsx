import { useState } from 'react';
import { ApiError } from '@/lib/api/client';
import { FormError } from '@/components/ui/FormError';
import { useApi } from '@/hooks/useApi';
import { useNasSession } from '@/hooks/useNasSession';
import type { NasImportResult, Run } from '@/types/editorial';
import './NasPhotoImport.css';

export function NasArticleImport({
  project,
  busy,
  run,
}: {
  project: string;
  busy: boolean;
  run: Run;
}) {
  const api = useApi();
  const { connected, checking, setConnected } = useNasSession();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ project: string; value: NasImportResult }>();
  if (checking || !connected) return null;

  async function load() {
    if (!project || pending || busy) return;
    setPending(true);
    setError('');
    setResult(undefined);
    try {
      await run(async () => {
        try {
          const value = await api.importNasArticles(project);
          setResult({ project, value });
        } catch (cause) {
          if (cause instanceof ApiError && cause.status === 403) setConnected(false);
          setError(cause instanceof Error ? cause.message : 'NAS에서 원고를 가져오지 못했습니다.');
          throw cause;
        }
      });
    } finally {
      setPending(false);
    }
  }

  const issues = result?.project === project ? result.value.issues : undefined;
  return (
    <div className="nas-article-import">
      <button
        type="button"
        className="button"
        disabled={!project || busy || pending}
        onClick={() => void load()}
      >
        {pending ? 'NAS에서 원고를 가져오는 중…' : 'NAS에서 불러오기'}
      </button>
      {issues && (
        <div role="status">
          {issues.length === 0 ? (
            <p>기사집배신에서 호수 폴더를 찾지 못했습니다.</p>
          ) : (
            <ul>
              {issues.map((issue) => (
                <li key={issue.issue}>
                  <strong>{issue.issue}호</strong>{' '}
                  {`새 원고 ${issue.articles}건 / 추가 사진 ${issue.photos}장 / 기존 원고 ${issue.skipped_articles}건 / 미연결 사진 ${issue.unmatched_photos}장`}
                  {!!issue.skipped_files && ` / 처리 보류 파일 ${issue.skipped_files}개`}
                  {issue.error && <p>{issue.error}</p>}
                  {issue.warnings.length > 0 && (
                    <ul>
                      {issue.warnings.map((warning, index) => (
                        <li key={index}>{warning}</li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <FormError message={error} />
    </div>
  );
}
