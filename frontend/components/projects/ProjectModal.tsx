import { useState } from 'react';
import { type Project } from '@/types/editorial';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useApi } from '@/hooks/useApi';
import { type Common } from '@/types/forms';

export function ProjectModal({
  close,
  run,
  busy,
  saved,
}: Common & { saved: (project: Project) => void }) {
  const api = useApi();
  const [name, setName] = useState('');
  return (
    <Modal
      title="신문 프로젝트 만들기"
      description="한 신문의 자료와 편집 작업을 함께 관리합니다."
      close={close}
      dirty={!!name}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            saved(await api.send<Project>('/api/projects', { name: name.trim() }));
            close();
          }, '프로젝트를 만들었습니다.');
        }}
      >
        <Field label="신문 이름">
          <input
            autoFocus
            required
            maxLength={256}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="신문 또는 발행처 이름"
          />
        </Field>
        <div className="modal-actions">
          <button className="btn button" type="button" onClick={close}>
            취소
          </button>
          <button className="btn button primary" disabled={busy || !name.trim()}>
            프로젝트 만들기
          </button>
        </div>
      </form>
    </Modal>
  );
}
