import { Modal } from '@/components/ui/Modal';
import { ModelConnectionForm } from '@/components/settings/ModelConnectionForm';

export function ConnectionModal({
  close,
  connected,
  modelChanged,
  retry,
}: {
  close: () => void;
  connected: boolean;
  modelChanged: () => Promise<void>;
  retry: () => void;
}) {
  return (
    <Modal title="연결 설정" description="자동 편집에 사용할 모델을 연결합니다." close={close}>
      {connected ? (
        <ModelConnectionForm changed={modelChanged} />
      ) : (
        <div className="info-box">
          <p>편집 서버에 연결할 수 없습니다. 서버 실행 상태를 확인해주세요.</p>
          <button className="btn button" onClick={retry}>
            서버 연결 다시 확인
          </button>
        </div>
      )}
    </Modal>
  );
}
