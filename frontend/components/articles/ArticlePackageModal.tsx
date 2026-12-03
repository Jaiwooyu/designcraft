import { useState } from 'react';
import { Upload, CheckCircle2 } from 'lucide-react';
import { type ArticleImportResult } from '@/types/editorial';
import { FormError } from '@/components/ui/FormError';
import { Modal } from '@/components/ui/Modal';
import { useApi } from '@/hooks/useApi';
import { type Common } from '@/types/forms';

export function ArticlePackageModal({
  project,
  close,
  run,
  busy,
  maxBytes,
  done,
}: Common & {
  project: string;
  maxBytes: number;
  done: () => void;
}) {
  const api = useApi();
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<ArticleImportResult | null>(null);
  const [error, setError] = useState('');
  return (
    <Modal
      title="기사·사진 ZIP 가져오기"
      className="modal-package"
      wide
      close={close}
      dirty={!!file && !result}
      description="평소 보관하는 원고·사진 폴더를 ZIP으로 압축해 한 번에 등록합니다."
    >
      {result ? (
        <>
          <div className="summary-strip">
            <CheckCircle2 size={24} />
            <div>
              <strong>
                기사 {result.articles.length}개 · 사진 {result.photo_count}장을 등록했습니다.
              </strong>
              <span>원고 보관함에서 제목·본문·사진 연결·캡션을 확인해주세요.</span>
            </div>
          </div>
          <div className="import-results">
            {result.articles.map((article) => (
              <div key={article.id}>
                <strong>{article.title}</strong>
                <span>
                  {article.source_path} · 사진 {article.photo_count}장
                </span>
              </div>
            ))}
          </div>
          <div className="import-notes">
            {result.warnings.map((warning, i) => (
              <p key={i}>{warning}</p>
            ))}
          </div>
          <div className="modal-actions">
            <button className="btn button primary" onClick={done}>
              원고 확인하기
            </button>
          </div>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setError('');
            if (!file || file.size > maxBytes) {
              setError(`ZIP 파일은 ${Math.round(maxBytes / 1024 / 1024)} MB 이하로 올려주세요.`);
              return;
            }
            void run(async () => {
              try {
                setResult(await api.importArticles(project, file));
              } catch (error) {
                setError((error as Error).message);
                throw error;
              }
            }, '기사·사진 ZIP을 가져왔습니다.');
          }}
        >
          <label className="drop-zone">
            <Upload size={28} />
            <strong>기사·사진 ZIP 선택</strong>
            <span>TXT · DOCX · HWP · HWPX 원고 / JPG · PNG 사진</span>
            <input
              type="file"
              accept=".zip"
              required
              disabled={busy}
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
          </label>

          <FormError message={error} />
          <div className="modal-actions">
            <button type="button" className="btn button" disabled={busy} onClick={close}>
              취소
            </button>
            <button className="btn button primary" disabled={busy || !file}>
              {busy ? '가져오는 중…' : '기사·사진 가져오기'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
