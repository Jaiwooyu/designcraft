import { useState } from 'react';
import { Upload, FileText } from 'lucide-react';
import { assetTypes } from '@/lib/api/client';
import { Field } from '@/components/ui/Field';
import { FormError } from '@/components/ui/FormError';
import { Modal } from '@/components/ui/Modal';
import { useApi } from '@/hooks/useApi';
import { type Common } from '@/types/forms';

export function UploadModal({
  project,
  close,
  run,
  busy,
  maxBytes,
  initialType = 'source',
}: Common & { project: string; maxBytes: number; initialType?: string }) {
  const api = useApi();
  const [type, setType] = useState(initialType);
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const accept: Record<string, string> = {
    source: '.idml,.zip',
    template: '.idml,.zip',
    photo: '.png,.jpg,.jpeg',
    reference: '.pdf',
    font: '.otf,.ttf,.zip',
  };
  return (
    <Modal
      title="공통 자료 등록"
      description="신문 프로젝트에서 계속 사용할 기존 지면과 폰트를 준비합니다."
      close={close}
      dirty={files.length > 0}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setError('');
          if (files.length > 32 || files.some((f) => f.size > maxBytes)) {
            setError(
              `한 번에 32개까지, 파일당 ${Math.round(maxBytes / 1024 / 1024)} MB까지 올릴 수 있습니다.`,
            );
            return;
          }
          void run(
            async () => {
              for (const [i, file] of files.entries()) {
                setProgress(`${i + 1} / ${files.length} · ${file.name}`);
                await api.upload(project, type, file);
                setFiles((left) => left.filter((f) => f !== file));
              }
              close();
            },
            ['source', 'template'].includes(type)
              ? '업로드했습니다. 분석과 면별 템플릿 생성을 자동으로 시작합니다.'
              : '자료를 등록했습니다.',
          );
        }}
      >
        <Field label="자료 종류">
          <select
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              setFiles([]);
            }}
          >
            {Object.entries(assetTypes)
              .filter(([key]) => key !== 'article-package')
              .map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
          </select>
        </Field>
        <label className="drop-zone">
          <Upload size={28} />
          <strong>파일을 선택해 업로드</strong>
          <span>
            {accept[type].replaceAll(',', ' · ')} · 파일당 최대 {Math.round(maxBytes / 1024 / 1024)}{' '}
            MB
          </span>
          <input
            key={type}
            type="file"
            multiple
            accept={accept[type]}
            required
            onChange={(e) => setFiles(Array.from(e.target.files || []))}
          />
        </label>

        {files.length > 0 && (
          <div className="selected-files">
            {files.map((f, i) => (
              <span key={i}>
                <FileText size={14} />
                {f.name}
              </span>
            ))}
          </div>
        )}
        <FormError message={error} />

        <div className="modal-actions">
          <button type="button" className="btn button" onClick={close} disabled={busy}>
            취소
          </button>
          <button className="btn button primary" disabled={busy || !files.length}>
            {busy ? '업로드 중…' : `${files.length || ''}개 파일 등록`}
          </button>
        </div>
      </form>
    </Modal>
  );
}
