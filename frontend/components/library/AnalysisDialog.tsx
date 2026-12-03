import { useState } from 'react';
import { type Asset } from '@/types/editorial';
import { Field } from '@/components/ui/Field';
import { FormError } from '@/components/ui/FormError';
import { Modal } from '@/components/ui/Modal';
import { useApi } from '@/hooks/useApi';
import { type Common } from '@/types/forms';

export function AnalysisDialog({
  project,
  assets,
  initialSource = '',
  close,
  run,
  busy,
}: Common & { project: string; assets: Asset[]; initialSource?: string }) {
  const api = useApi();
  const [source, setSource] = useState(initialSource);
  const [numbers, setNumbers] = useState('');
  const [error, setError] = useState('');
  const options = assets.filter((a) => ['source', 'template'].includes(a.data.type));
  return (
    <Modal
      title="지면 분석·템플릿 생성"
      description="호수 입력 없이 모든 면을 분석하고 면별 템플릿과 광고 자리를 함께 등록합니다."
      close={close}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setError('');
          const pages = numbers.trim() ? numbers.split(',').map((v) => Number(v.trim())) : null;
          if (
            pages &&
            (pages.length > 64 || pages.some((v) => !Number.isInteger(v) || v < 1 || v > 999))
          ) {
            setError('실제 면 번호를 1~999 사이 숫자로 쉼표로 구분해주세요.');
            return;
          }
          void run(async () => {
            await api.send(`/api/projects/${project}/page-preparations`, {
              source_asset_id: source,
              page_numbers: pages,
            });
            close();
          }, '분석과 면별 템플릿 생성을 접수했습니다. 자료실에서 진행 상태를 확인할 수 있습니다.');
        }}
      >
        <Field label="원본 지면">
          <select
            required
            value={source}
            disabled={busy}
            onChange={(e) => setSource(e.target.value)}
          >
            <option value="">원본을 선택하세요</option>
            {options.map((a) => (
              <option key={a.id} value={a.id}>
                {a.data.original_name}
              </option>
            ))}
          </select>
        </Field>
        <details className="advanced">
          <summary>면 번호 보정 (선택)</summary>
          <Field
            label="실제 면 번호"
            hint="예: 23,24. 비우면 원본 근거로 식별하며 불확실한 면은 확인 필요로 표시합니다."
          >
            <input
              value={numbers}
              onChange={(e) => setNumbers(e.target.value)}
              placeholder="23,24"
            />
          </Field>
        </details>
        <p className="hint">
          광고 공간은 분석된 위치에 자동 등록합니다. 생성 후 각 광고 자리의 ON/OFF만 선택하세요.
        </p>
        <FormError message={error} />
        {!options.length && (
          <p className="info-box">원본 IDML 또는 패키지 ZIP을 업로드하면 자동으로 시작합니다.</p>
        )}
        <div className="modal-actions">
          <button type="button" className="btn button" onClick={close} disabled={busy}>
            취소
          </button>
          <button className="btn button primary" disabled={busy || !source}>
            분석·템플릿 생성
          </button>
        </div>
      </form>
    </Modal>
  );
}
