import { useState } from 'react';
import { Plus, FileText } from 'lucide-react';
import { canonical } from '@/lib/api/client';
import { type Article, type Asset, type Schema } from '@/types/editorial';
import { AssetImage } from '@/components/ui/AssetImage';
import { Field } from '@/components/ui/Field';
import { FormError } from '@/components/ui/FormError';
import { Modal } from '@/components/ui/Modal';
import { useApi } from '@/hooks/useApi';
import { NasPhotoImport } from '@/components/articles/NasPhotoImport';
import { type Common } from '@/types/forms';

export function ArticleEditor({
  project,
  assets,
  article,
  nasConfigured,
  openNasWorkspace,
  leaveNasWorkspace,
  close,
  run,
  busy,
}: Common & {
  project: string;
  assets: Asset[];
  article?: Article;
  nasConfigured: boolean;
  openNasWorkspace: (id: string) => void;
  leaveNasWorkspace: () => void;
}) {
  const api = useApi();
  const [value, setValue] = useState<Schema['ArticleInput']>(
    article?.data || {
      title: '',
      subtitle: '',
      body: '',
      reporter: '',
      importance: null,
      photos: [],
      instructions: '',
    },
  );
  const [extraPhotos, setExtraPhotos] = useState<Asset[]>([]);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const update = (data: Partial<Schema['ArticleInput']>) => {
    setDirty(true);
    setValue((prev) => ({ ...prev, ...data }));
  };
  const photos = [...assets, ...extraPhotos].filter(
    (a, i, all) => a.data.type === 'photo' && all.findIndex((b) => b.id === a.id) === i,
  );
  const selected = value.photos || [];
  function attachPhoto(asset: Asset) {
    setExtraPhotos((previous) => [...previous, asset]);
    setDirty(true);
    setValue((previous) => {
      const attached = previous.photos || [];
      if (attached.some((photo) => canonical(photo.asset_id) === canonical(asset.id)))
        return previous;
      return { ...previous, photos: [...attached, { asset_id: asset.id, caption: '' }] };
    });
  }
  async function importText(file?: File) {
    if (!file) return;
    if (file.size > 800_000) {
      setError('원고는 200,000자까지 입력할 수 있습니다.');
      return;
    }
    const text = await file.text();
    if (text.length > 200_000) {
      setError('원고는 200,000자까지 입력할 수 있습니다.');
      return;
    }
    update({ body: text });
  }
  return (
    <Modal
      title={article ? '원고 수정' : '새 원고 등록'}
      close={() => {
        if (!busy) close();
      }}
      wide
      dirty={dirty}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!project) return;
          void run(async () => {
            await api.send(
              article ? `/api/articles/${article.id}` : `/api/projects/${project}/articles`,
              article ? { ...value, expected_version: article.version } : value,
              article ? 'PUT' : 'POST',
            );
            close();
          }, '원고를 저장했습니다.');
        }}
      >
        <div className="form-grid">
          <Field label="제목" wide>
            <input
              autoFocus
              required
              maxLength={4096}
              value={value.title}
              onChange={(e) => update({ title: e.target.value })}
              placeholder="기사 제목을 입력하세요"
            />
          </Field>
          <Field label="부제" wide>
            <input
              maxLength={4096}
              value={value.subtitle || ''}
              onChange={(e) => update({ subtitle: e.target.value })}
            />
          </Field>
          <Field label="기자명">
            <input
              maxLength={4096}
              value={value.reporter || ''}
              onChange={(e) => update({ reporter: e.target.value })}
            />
          </Field>
          <Field label="편집 중요도">
            <select
              value={value.importance || ''}
              onChange={(e) =>
                update({
                  importance: (e.target.value as Schema['ArticleInput']['importance']) || null,
                })
              }
            >
              <option value="">지정하지 않음</option>
              <option value="lead">주기사</option>
              <option value="normal">일반 기사</option>
              <option value="brief">짧은 기사</option>
            </select>
          </Field>
        </div>
        <div className="field-heading">
          <span>본문</span>
          <label className="text-upload">
            TXT 불러오기
            <input
              type="file"
              accept=".txt"
              onChange={(e) => void importText(e.target.files?.[0])}
            />
          </label>
        </div>
        <textarea
          className="body-editor"
          aria-label="본문"
          required
          maxLength={200_000}
          value={value.body}
          onChange={(e) => update({ body: e.target.value })}
          placeholder="기사 원문 전체를 입력하세요. 편집 과정에서 임의로 요약하지 않습니다."
        />
        <p className="character-count">{value.body.length.toLocaleString()}자</p>
        <div className="field-heading">
          <span>
            관련 사진 <small>{selected.length}개 연결</small>
          </span>
          <label className="text-upload">
            <Plus size={14} />
            사진 업로드
            <input
              type="file"
              accept=".png,.jpg,.jpeg"
              disabled={!project || busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file)
                  void run(async () => {
                    const asset = await api.upload(project, 'photo', file);
                    attachPhoto(asset);
                  }, '사진을 업로드했습니다.');
              }}
            />
          </label>
        </div>
        <p className="hint">
          사진을 원고에 연결합니다. 실제 지면에 사용할지는 편집 작업에서 별도로 선택합니다.
        </p>
        {nasConfigured ? (
          <NasPhotoImport
            project={project}
            busy={busy}
            run={run}
            attach={attachPhoto}
            openWorkspace={
              article
                ? undefined
                : (id) => {
                    if (
                      selected.length &&
                      !confirm(
                        '내 NAS 작업공간으로 전환하면 현재 초안에 연결한 기존 프로젝트 사진이 빠집니다. 전환할까요?',
                      )
                    )
                      return;
                    setExtraPhotos([]);
                    setValue((previous) => ({ ...previous, photos: [] }));
                    openNasWorkspace(id);
                  }
            }
            leaveWorkspace={leaveNasWorkspace}
            canLeaveWorkspace={() =>
              !dirty || confirm('저장하지 않은 원고 입력이 있습니다. NAS 연결을 끊을까요?')
            }
          />
        ) : null}
        {!project && (
          <p className="hint">원고를 저장하려면 프로젝트를 선택하거나 NAS에 연결하세요.</p>
        )}
        {!photos.length && (
          <div className="photo-empty">
            <FileText size={28} strokeWidth={1.4} />
            <p>연결된 사진이 없습니다.</p>
          </div>
        )}
        <div className="photo-picker">
          {photos.map((photo) => {
            const attached = selected.find((p) => canonical(p.asset_id) === photo.id);
            return (
              <div key={photo.id} className={`photo-option ${attached ? 'selected' : ''}`}>
                <label>
                  <AssetImage id={photo.id} alt={photo.data.original_name} />
                  <span>
                    <input
                      type="checkbox"
                      checked={!!attached}
                      onChange={(e) =>
                        update({
                          photos: e.target.checked
                            ? [...selected, { asset_id: photo.id, caption: '' }]
                            : selected.filter((p) => canonical(p.asset_id) !== photo.id),
                        })
                      }
                    />
                    {photo.data.original_name}
                  </span>
                </label>
                {attached && (
                  <input
                    aria-label={`${photo.data.original_name} 캡션`}
                    placeholder="사진 캡션"
                    maxLength={4096}
                    value={attached.caption || ''}
                    onChange={(e) =>
                      update({
                        photos: selected.map((p) =>
                          canonical(p.asset_id) === photo.id
                            ? { ...p, caption: e.target.value }
                            : p,
                        ),
                      })
                    }
                  />
                )}
              </div>
            );
          })}
        </div>
        <Field label="이 기사에 대한 편집 지시">
          <textarea
            rows={2}
            maxLength={4096}
            value={value.instructions || ''}
            onChange={(e) => update({ instructions: e.target.value })}
          />
        </Field>
        <FormError message={error} />
        <div className="modal-actions">
          <button
            className="btn button"
            type="button"
            onClick={() => {
              if (!dirty || confirm('작성 중인 원고를 닫을까요?')) close();
            }}
          >
            취소
          </button>
          <button className="btn button primary" disabled={busy || !project}>
            원고 저장
          </button>
        </div>
      </form>
    </Modal>
  );
}
