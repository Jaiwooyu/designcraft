import { useEffect, useState, type FormEvent } from 'react';
import { Check, Image, Plus, Trash2, Upload, FileText, CheckCircle2 } from 'lucide-react';
import {
  assetTypes,
  canonical,
  type Article,
  type ArticleImportResult,
  type Analysis,
  type Asset,
  type Job,
  type Project,
  type Run,
  type Schema,
  type Template,
} from './api/client';
import { AssetImage, Field, FormError, Modal, useApi } from './components';
import { ModelConnectionForm } from './ModelConnectionForm';
import { NasPhotoImport } from './NasPhotoImport';
import { defaultTemplates, type DefaultSource } from './defaultTemplates';

type Common = { close: () => void; run: Run; busy: boolean };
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
          void run(async () => {
            for (const [i, file] of files.entries()) {
              setProgress(`${i + 1} / ${files.length} · ${file.name}`);
              await api.upload(project, type, file);
              setFiles((left) => left.filter((f) => f !== file));
            }
            close();
          }, '자료를 등록했습니다.');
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
        {['source', 'template'].includes(type) && (
          <p className="hint">
            IDML 파일이나 기존 패키지 ZIP을 그대로 올리세요. 패키지 폴더 안의 IDML 한 개와 Links/,
            Document Fonts/를 함께 읽습니다. INDD만 있는 패키지는 IDML도 포함해주세요.
          </p>
        )}
        {type === 'font' && (
          <p className="hint">
            TTF·OTF 파일 또는 폰트 폴더 ZIP을 올리세요. 등록한 폰트는 이후 지면 분석과 편집에 기본
            적용되며, 작업마다 다시 선택하지 않아도 됩니다.
          </p>
        )}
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
        {progress && busy && (
          <p role="status" className="hint">
            {progress}
          </p>
        )}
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
          {file && <p className="hint">{file.name}</p>}
          <p className="hint">
            기사별 폴더에 원고와 사진을 함께 넣어주세요. 제목은 원고 파일명으로 채웁니다.
          </p>
          <details className="import-help">
            <summary>원고 형식과 사진 연결 안내</summary>
            <p className="hint">
              한 폴더에 여러 원고가 있으면 원고와 같은 파일명 또는 파일명_01 형태의 사진을
              연결합니다. 소속이 모호한 사진은 자료실에 보관하고 결과에 표시합니다.
            </p>
            <p className="hint">
              본문은 일반 텍스트로 가져옵니다. 사진은 별도 파일로 넣어주세요. 문서 서식·내장 그림과
              암호·DRM·배포용 HWP는 지원하지 않습니다.
            </p>
          </details>
          {busy && (
            <p role="status" className="hint">
              ZIP을 업로드하고 원고와 사진을 읽고 있습니다…
            </p>
          )}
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

export function ArticleEditor({
  project,
  assets,
  article,
  nasConfigured,
  close,
  run,
  busy,
}: Common & { project: string; assets: Asset[]; article?: Article; nasConfigured: boolean }) {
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
      description="기사 원문과 관련 사진·캡션을 함께 보관합니다."
      close={() => {
        if (!busy) close();
      }}
      wide
      dirty={dirty}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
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
          <NasPhotoImport project={project} busy={busy} run={run} attach={attachPhoto} />
        ) : (
          <p className="hint">
            NAS 사진 가져오기는 서버에서 편집 작업자 접근을 설정하면 사용할 수 있습니다.
          </p>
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
          <button className="btn button primary" disabled={busy}>
            원고 저장
          </button>
        </div>
      </form>
    </Modal>
  );
}

type AdRow = { name: string; x: number; y: number; width: number; height: number; names: string };
export function TemplateEditor({
  project,
  assets,
  initialAsset,
  close,
  run,
  busy,
}: Common & { project: string; assets: Asset[]; initialAsset?: string }) {
  const api = useApi();
  const [name, setName] = useState('');
  const [asset, setAsset] = useState(initialAsset || '');
  const [guide, setGuide] = useState('');
  const [replace, setReplace] = useState('');
  const [index, setIndex] = useState(0);
  const [ads, setAds] = useState<AdRow[]>([]);
  const [error, setError] = useState('');
  return (
    <Modal
      title="템플릿 등록"
      description="실제 편집을 시작할 빈 IDML과 확인한 광고 자리를 등록합니다."
      close={close}
      wide
      dirty={!!name || !!guide || ads.length > 0}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setError('');
          if (
            ads.some((a) => !a.name.trim()) ||
            new Set(ads.map((a) => a.name.trim())).size !== ads.length
          ) {
            setError('광고 자리 이름은 비어 있거나 중복될 수 없습니다.');
            return;
          }
          void run(async () => {
            await api.send(`/api/projects/${project}/templates`, {
              name,
              asset_id: asset,
              guide,
              page_index: index,
              replaceable_names: replace
                .split('\n')
                .map((s) => s.trim())
                .filter(Boolean),
              ad_slots: Object.fromEntries(
                ads.map(({ name, x, y, width, height }) => [name.trim(), { x, y, width, height }]),
              ),
              ad_slot_names: Object.fromEntries(
                ads.map((a) => [
                  a.name.trim(),
                  a.names
                    .split('\n')
                    .map((s) => s.trim())
                    .filter(Boolean),
                ]),
              ),
            });
            close();
          }, '템플릿을 등록했습니다.');
        }}
      >
        <div className="form-grid">
          <Field label="템플릿 이름">
            <input
              required
              value={name}
              maxLength={256}
              onChange={(e) => setName(e.target.value)}
              placeholder="템플릿 이름"
            />
          </Field>
          <Field label="편집 시작 IDML">
            <select required value={asset} onChange={(e) => setAsset(e.target.value)}>
              <option value="">자료 선택</option>
              {assets
                .filter((a) => ['template', 'source'].includes(a.data.type))
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.data.original_name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="내부 페이지 인덱스" hint="0부터 시작하며 실제 면 번호와 다릅니다.">
            <input
              type="number"
              min={0}
              max={999}
              required
              value={index}
              onChange={(e) => setIndex(Number(e.target.value))}
            />
          </Field>
        </div>
        <Field label="템플릿 가이드">
          <textarea
            rows={4}
            maxLength={100_000}
            value={guide}
            onChange={(e) => setGuide(e.target.value)}
          />
        </Field>
        <div className="field-heading">
          <span>
            확인한 광고 자리 <small>{ads.length}곳</small>
          </span>
          <button
            type="button"
            className="btn button small"
            disabled={ads.length >= 32}
            onClick={() =>
              setAds((prev) => [
                ...prev,
                { name: '', x: 0, y: 0, width: 100, height: 100, names: '' },
              ])
            }
          >
            <Plus size={14} />
            광고 자리 추가
          </button>
        </div>
        <p className="hint">
          원본에서 확인한 자리를 입력하세요. 좌표와 크기는 spread 공간의 pt 단위입니다.
        </p>
        {ads.map((ad, i) => (
          <div className="ad-row" key={i}>
            <input
              aria-label={`광고 ${i + 1} 이름`}
              placeholder="광고 자리 이름"
              required
              value={ad.name}
              onChange={(e) =>
                setAds((p) => p.map((a, n) => (n === i ? { ...a, name: e.target.value } : a)))
              }
            />
            <div className="ad-coordinates">
              {(['x', 'y', 'width', 'height'] as const).map((key) => (
                <Field key={key} label={{ x: 'X', y: 'Y', width: '너비', height: '높이' }[key]}>
                  <input
                    type="number"
                    min={['width', 'height'].includes(key) ? 0.01 : -100_000}
                    max={20_000}
                    step="any"
                    value={ad[key]}
                    onChange={(e) =>
                      setAds((p) =>
                        p.map((a, n) => (n === i ? { ...a, [key]: Number(e.target.value) } : a)),
                      )
                    }
                  />
                </Field>
              ))}
              <button
                type="button"
                className="icon-button"
                aria-label={`광고 ${i + 1} 삭제`}
                onClick={() => setAds((p) => p.filter((_, n) => n !== i))}
              >
                <Trash2 size={17} />
              </button>
            </div>
            <textarea
              rows={2}
              placeholder="이 광고에 속한 확인된 객체 이름 (한 줄에 하나, 선택)"
              aria-label={`광고 ${i + 1} 객체 이름`}
              value={ad.names}
              onChange={(e) =>
                setAds((p) => p.map((a, n) => (n === i ? { ...a, names: e.target.value } : a)))
              }
            />
          </div>
        ))}
        <details className="advanced">
          <summary>교체 가능한 원본 프레임 설정</summary>
          <Field
            label="확인된 객체 이름"
            hint="교체해도 되는 프레임의 실제 이름만 한 줄에 하나씩 입력하세요."
          >
            <textarea rows={3} value={replace} onChange={(e) => setReplace(e.target.value)} />
          </Field>
        </details>
        <FormError message={error} />
        <div className="modal-actions">
          <button className="btn button" type="button" onClick={close}>
            취소
          </button>
          <button className="btn button primary" disabled={busy}>
            템플릿 등록
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function AnalysisDialog({
  project,
  assets,
  extract,
  close,
  run,
  busy,
}: Common & { project: string; assets: Asset[]; extract: boolean }) {
  const api = useApi();
  const [sources, setSources] = useState<Record<string, string>>({});
  const [source, setSource] = useState('');
  const [page, setPage] = useState('');
  const [index, setIndex] = useState('0');
  const [error, setError] = useState('');
  const options = assets.filter((a) => a.data.type === 'source');
  return (
    <Modal
      title={extract ? '빈 템플릿 추출' : '원본 분석 실행'}
      description={
        extract
          ? '원본의 실제 한 면에서 편집 시작용 템플릿을 만듭니다.'
          : '소스별 서식·프레임과 기사 연결 근거를 추출합니다.'
      }
      close={close}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setError('');
          if (
            !extract &&
            (!Object.keys(sources).length ||
              Object.values(sources).some((v) => !v || Number(v) < 1) ||
              Object.keys(sources).length > 16)
          ) {
            setError('호수를 입력한 원본을 1~16개 선택해주세요.');
            return;
          }
          void run(async () => {
            await api.send(
              `/api/projects/${project}/${extract ? 'templates/extract' : 'analyses'}`,
              extract
                ? { source_asset_id: source, printed_page: Number(page), page_index: Number(index) }
                : {
                    sources: Object.entries(sources).map(([asset_id, issue]) => ({
                      asset_id,
                      issue: Number(issue),
                    })),
                  },
            );
            close();
          }, '작업을 접수했습니다. 자료실에서 진행 상태를 확인할 수 있습니다.');
        }}
      >
        {extract ? (
          <>
            <Field label="원본 IDML">
              <select required value={source} onChange={(e) => setSource(e.target.value)}>
                <option value="">원본 선택</option>
                {options.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.data.original_name}
                  </option>
                ))}
              </select>
            </Field>
            <div className="form-grid">
              <Field label="실제 면 번호">
                <input
                  type="number"
                  min={1}
                  max={999}
                  required
                  value={page}
                  onChange={(e) => setPage(e.target.value)}
                />
              </Field>
              <Field label="내부 페이지 인덱스" hint="0부터 시작합니다.">
                <input
                  type="number"
                  min={0}
                  max={999}
                  required
                  value={index}
                  onChange={(e) => setIndex(e.target.value)}
                />
              </Field>
            </div>
          </>
        ) : (
          <div className="source-options">
            {options.map((a) => (
              <div className="source-option" key={a.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={a.id in sources}
                    onChange={(e) =>
                      setSources((prev) => {
                        const next = { ...prev };
                        if (e.target.checked) next[a.id] = '';
                        else delete next[a.id];
                        return next;
                      })
                    }
                  />
                  {a.data.original_name}
                </label>
                {a.id in sources && (
                  <input
                    aria-label={`${a.data.original_name} 호수`}
                    type="number"
                    min={1}
                    max={999999}
                    required
                    placeholder="호수"
                    value={sources[a.id]}
                    onChange={(e) => setSources((p) => ({ ...p, [a.id]: e.target.value }))}
                  />
                )}
              </div>
            ))}
          </div>
        )}
        {!options.length && (
          <div className="info-box">자료실에서 원본 IDML을 먼저 업로드해주세요.</div>
        )}
        <FormError message={error} />
        <div className="modal-actions">
          <button type="button" className="btn button" onClick={close}>
            취소
          </button>
          <button className="btn button primary" disabled={busy || !options.length}>
            작업 시작
          </button>
        </div>
      </form>
    </Modal>
  );
}

type Decision = { decision: '' | 'use' | 'omit'; ids: string[]; reason: string };
export function EditWizard({
  project,
  articles,
  templates,
  close,
  run,
  busy,
  saved,
}: Common & {
  project: string;
  articles: Article[];
  templates: Template[];
  saved: (job: Job) => void;
}) {
  const api = useApi();
  const [step, setStep] = useState(0);
  const [templateId, setTemplate] = useState('');
  const [identity, setIdentity] = useState({
    issue: '',
    printed_page: '',
    section: '',
    publication_date: '',
  });
  const [instructions, setInstructions] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [ads, setAds] = useState<Record<string, string>>({});
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  const [shared, setShared] = useState<DefaultSource[]>([]);
  const [createdTemplate, setCreatedTemplate] = useState<Template | null>(null);
  const [preparingTemplate, setPreparingTemplate] = useState(false);
  useEffect(() => {
    let active = true;
    void api
      .get<DefaultSource[]>('/api/shared-sources')
      .then((items) => {
        if (active) setShared(items);
      })
      .catch(() => {
        if (active) setShared([]);
      });
    return () => {
      active = false;
    };
  }, [api]);
  const template =
    templates.find((t) => t.id === templateId) ||
    (createdTemplate?.id === templateId ? createdTemplate : undefined);
  const defaults = defaultTemplates(shared);
  async function selectDefault(id: string, index: number, page: number) {
    const existing = [createdTemplate, ...templates].find((item) => {
      const source = item?.data.observations?.local_default as
        { source_id?: string; page_index?: number } | undefined;
      return source?.source_id === id && source.page_index === index;
    });
    if (existing) {
      setCreatedTemplate(existing);
      setTemplate(existing.id);
      return;
    }
    setPreparingTemplate(true);
    setError('');
    try {
      await run(async () => {
        const source = await api.send<Asset>(`/api/projects/${project}/shared-sources/${id}`);
        const initial = await api.send<Analysis>(`/api/projects/${project}/templates/extract`, {
          source_asset_id: source.id,
          page_index: index,
          printed_page: page,
        });
        let analysis = initial;
        for (
          let i = 0;
          i < 630 && ['queued', 'running', 'cancelling'].includes(analysis.data.status);
          i++
        ) {
          await new Promise((resolve) => setTimeout(resolve, 500));
          analysis = await api.get<Analysis>(`/api/resources/${initial.id}`);
        }
        if (analysis.data.status !== 'succeeded') {
          throw new Error(analysis.data.error || '기본 템플릿을 준비하지 못했습니다.');
        }
        const asset = await api.send<Asset>(`/api/projects/${project}/assets/from-analysis`, {
          analysis_id: analysis.id,
          filename: 'template.idml',
        });
        const result = await api.send<Template>(`/api/projects/${project}/templates`, {
          name: `1867호 ${page}면 기본`,
          asset_id: asset.id,
          page_index: 0,
          analysis_id: analysis.id,
          observations: { local_default: { source_id: id, page_index: index } },
        });
        setCreatedTemplate(result);
        setTemplate(result.id);
      }, '기본 템플릿을 준비했습니다.');
    } finally {
      setPreparingTemplate(false);
    }
  }
  const chosen = articles.filter((a) => selected.includes(a.id));
  function valid(index: number) {
    if (
      index === 0 &&
      (preparingTemplate ||
        !template ||
        Object.values(identity).some((v) => !v.trim()) ||
        Number(identity.issue) < 1 ||
        Number(identity.printed_page) < 1)
    )
      return '템플릿과 지면 정보를 모두 입력해주세요.';
    if (
      index === 0 &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(identity.publication_date) ||
        !Number.isFinite(Date.parse(identity.publication_date)) ||
        new Date(identity.publication_date).toISOString().slice(0, 10) !==
          identity.publication_date)
    )
      return '발행일을 YYYY-MM-DD 형식의 올바른 날짜로 입력해주세요.';
    if (
      index === 1 &&
      (!chosen.length ||
        chosen.some((a) => {
          const d = decisions[a.id];
          return (
            !d?.decision ||
            (d.decision === 'use' && !d.ids.length) ||
            (d.decision === 'omit' && !d.reason.trim())
          );
        }))
    )
      return '기사를 선택하고 기사마다 사진 사용 여부를 확인해주세요. 사진을 생략하면 이유를 적어주세요.';
    if (
      index === 2 &&
      (!confirmed || Object.keys(template?.data.ad_slots || {}).some((key) => !ads[key]))
    )
      return '모든 광고 자리의 사용 여부와 광고 검토 확인이 필요합니다.';
    return '';
  }
  function next() {
    const message = valid(step);
    setError(message);
    if (!message) setStep((s) => s + 1);
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    for (let i = 0; i < 3; i++) {
      const message = valid(i);
      if (message) {
        setError(message);
        setStep(i);
        return;
      }
    }
    void run(async () => {
      const job = await api.send<Job>(`/api/projects/${project}/edit-jobs`, {
        template_id: templateId,
        article_ids: selected,
        ...identity,
        issue: Number(identity.issue),
        printed_page: Number(identity.printed_page),
        instructions,
        ads_reviewed: confirmed,
        ads: Object.fromEntries(Object.entries(ads).map(([k, v]) => [k, v === 'yes'])),
        photos: chosen.map((a) => ({
          article_id: a.id,
          decision: decisions[a.id].decision,
          asset_ids: decisions[a.id].ids,
          reason: decisions[a.id].reason,
        })),
        font_asset_ids: null,
      });
      saved(job);
      close();
    }, '편집 작업을 만들었습니다.');
  }
  const changeDecision = (id: string, value: Partial<Decision>) =>
    setDecisions((prev) => ({
      ...prev,
      [id]: { ...(prev[id] || { decision: '', ids: [], reason: '' }), ...value },
    }));
  return (
    <Modal
      title="새 지면 만들기 · Assemble"
      description="지면 슬롯에 템플릿·원고·사진·광고를 배정하고 이번 작업의 편집 스냅샷을 구성합니다."
      close={close}
      wide
      dirty={!!templateId || selected.length > 0}
    >
      <div className="wizard-steps">
        {['1. 지면·템플릿 슬롯', '2. 원고·사진 슬롯 배정', '3. 광고 슬롯·스냅샷 확정'].map(
          (title, i) => (
            <span key={title} className={i === step ? 'current' : i < step ? 'complete' : ''}>
              <i>{i < step ? <Check size={14} /> : i + 1}</i>
              {title}
            </span>
          ),
        )}
      </div>
      <div className="assemble-slot-bar" aria-label="슬롯 구성 현황">
        <span className={`slot-pill ${template ? 'filled' : ''}`}>
          템플릿: <strong>{template ? template.data.name : '미선택'}</strong>
        </span>
        <span className={`slot-pill ${chosen.length > 0 ? 'filled' : ''}`}>
          원고 슬롯: <strong>{chosen.length}건 배정</strong>
        </span>
        <span
          className={`slot-pill ${
            chosen.length > 0 &&
            chosen.every((a) => {
              const d = decisions[a.id];
              return (
                d?.decision &&
                ((d.decision === 'use' && d.ids.length > 0) ||
                  (d.decision === 'omit' && d.reason.trim().length > 0))
              );
            })
              ? 'filled'
              : ''
          }`}
        >
          사진 슬롯:{' '}
          <strong>
            {chosen.reduce((n, a) => n + (decisions[a.id]?.ids.length || 0), 0)}장 연결
          </strong>
        </span>
        <span className={`slot-pill ${confirmed ? 'filled' : ''}`}>
          광고 슬롯:{' '}
          <strong>
            {Object.keys(template?.data.ad_slots || {}).length
              ? `${Object.keys(ads).length}/${Object.keys(template?.data.ad_slots || {}).length} 결정`
              : confirmed
                ? '전면 기사 확정'
                : '확인 대기'}
          </strong>
        </span>
      </div>
      <form onSubmit={submit}>
        {step === 0 && (
          <>
            <Field label="편집 템플릿">
              <select
                required
                disabled={busy || preparingTemplate}
                value={templateId}
                onChange={(e) => {
                  const value = e.target.value;
                  setTemplate(value.startsWith('default:') ? '' : value);
                  setAds({});
                  setConfirmed(false);
                  if (value.startsWith('default:')) {
                    const [, id, index, page] = value.split(':');
                    void selectDefault(id, Number(index), Number(page));
                  }
                }}
              >
                <option value="">템플릿 선택</option>
                {defaults.length > 0 && (
                  <optgroup label="1867호 기본 템플릿">
                    {defaults.map((item) => (
                      <option
                        key={`${item.id}:${item.index}`}
                        value={`default:${item.id}:${item.index}:${item.page}`}
                      >
                        {item.label}
                      </option>
                    ))}
                  </optgroup>
                )}
                {createdTemplate && !templates.some((t) => t.id === createdTemplate.id) && (
                  <option value={createdTemplate.id}>{createdTemplate.data.name}</option>
                )}
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.data.name}
                  </option>
                ))}
              </select>
            </Field>
            {preparingTemplate && (
              <p role="status" className="hint">
                기본 템플릿을 준비하고 있습니다. 잠시 기다려주세요.
              </p>
            )}
            {defaults.length > 0 && (
              <p className="hint">
                1867호 원본에서 기사를 비운 지면을 만듭니다. 광고와 고정 요소는 자동 보장되지
                않으므로 확인해 주세요.
              </p>
            )}
            {!templates.length && !defaults.length && (
              <div className="info-box">
                자료·템플릿에서 편집 시작용 템플릿을 먼저 등록해주세요.
              </div>
            )}
            <div className="form-grid">
              {Object.entries({
                issue: '호수',
                printed_page: '실제 면 번호',
                section: '면명',
                publication_date: '발행일',
              }).map(([key, name]) => (
                <Field key={key} label={name}>
                  <input
                    required
                    type={['issue', 'printed_page'].includes(key) ? 'number' : 'text'}
                    placeholder={key === 'publication_date' ? 'YYYY-MM-DD' : undefined}
                    pattern={key === 'publication_date' ? '[0-9]{4}-[0-9]{2}-[0-9]{2}' : undefined}
                    min={1}
                    max={key === 'issue' ? 999999 : key === 'printed_page' ? 999 : undefined}
                    maxLength={256}
                    value={identity[key as keyof typeof identity]}
                    onChange={(e) => setIdentity((prev) => ({ ...prev, [key]: e.target.value }))}
                  />
                </Field>
              ))}
            </div>
            {template && (
              <p className="hint">
                템플릿 내부 페이지 인덱스: {template.data.page_index || 0} · 실제 면 번호는 위에
                별도로 입력합니다.
              </p>
            )}
            <Field label="이번 작업의 편집 지시">
              <textarea
                rows={3}
                maxLength={4096}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
              />
            </Field>
          </>
        )}
        {step === 1 && (
          <>
            <p className="hint">관련 사진이 있어도 모든 기사에 사진을 사용할 필요는 없습니다.</p>
            <div className="article-checklist">
              {articles.map((article) => {
                const checked = selected.includes(article.id);
                const decision = decisions[article.id];
                return (
                  <div key={article.id} className={`article-choice ${checked ? 'selected' : ''}`}>
                    <label className="article-choice-title">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setSelected((prev) =>
                            e.target.checked
                              ? [...prev, article.id]
                              : prev.filter((id) => id !== article.id),
                          )
                        }
                      />
                      <span>
                        {article.data.title}
                        <small>
                          {article.data.body.length.toLocaleString()}자 · 사진{' '}
                          {article.data.photos?.length || 0}장
                        </small>
                      </span>
                    </label>
                    {checked && (
                      <div className="photo-decision">
                        <div className="choice-buttons">
                          <button
                            type="button"
                            className={decision?.decision === 'use' ? 'chosen' : ''}
                            disabled={!article.data.photos?.length}
                            onClick={() =>
                              changeDecision(article.id, { decision: 'use', reason: '' })
                            }
                          >
                            <Image size={16} />
                            사진 사용
                          </button>
                          <button
                            type="button"
                            className={decision?.decision === 'omit' ? 'chosen' : ''}
                            onClick={() =>
                              changeDecision(article.id, { decision: 'omit', ids: [] })
                            }
                          >
                            <FileText size={16} />
                            사진 없이 편집
                          </button>
                        </div>
                        {decision?.decision === 'omit' && (
                          <input
                            required
                            aria-label={`${article.data.title} 사진 생략 이유`}
                            placeholder="사진을 사용하지 않는 이유"
                            maxLength={4096}
                            value={decision.reason}
                            onChange={(e) => changeDecision(article.id, { reason: e.target.value })}
                          />
                        )}
                        {decision?.decision === 'use' && (
                          <div className="photo-checks">
                            {article.data.photos?.map((photo) => {
                              const id = canonical(photo.asset_id);
                              return (
                                <label key={id}>
                                  <AssetImage id={id} />
                                  <span>
                                    <input
                                      type="checkbox"
                                      checked={decision.ids.includes(id)}
                                      onChange={(e) =>
                                        changeDecision(article.id, {
                                          ids: e.target.checked
                                            ? [...decision.ids, id]
                                            : decision.ids.filter((p) => p !== id),
                                        })
                                      }
                                    />
                                    {photo.caption || '캡션 없음'}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {!articles.length && (
              <div className="info-box">원고 보관함에서 기사를 먼저 등록해주세요.</div>
            )}
          </>
        )}
        {step === 2 && (
          <>
            <div className="summary-strip">
              <CheckCircle2 size={23} />
              <div>
                <strong>
                  {identity.issue}호 · {identity.printed_page}면 · {identity.section}
                </strong>
                <span>
                  {chosen.length}개 기사 ·{' '}
                  {chosen.reduce((n, a) => n + (decisions[a.id]?.ids.length || 0), 0)}장 사진 ·{' '}
                  {template?.data.name}
                </span>
              </div>
            </div>
            <h3 className="section-label">광고 사용 여부</h3>
            {Object.entries(template?.data.ad_slots || {}).map(([key, rect]) => (
              <Field
                key={key}
                label={key}
                hint={`${rect.width} × ${rect.height} pt · (${rect.x}, ${rect.y})`}
              >
                <select
                  required
                  value={ads[key] || ''}
                  onChange={(e) => setAds((p) => ({ ...p, [key]: e.target.value }))}
                >
                  <option value="">사용 여부를 선택하세요</option>
                  <option value="yes">광고 있음 · 해당 공간 비우기</option>
                  <option value="no">광고 없음 · 기사 편집에 사용</option>
                </select>
              </Field>
            ))}
            {!Object.keys(template?.data.ad_slots || {}).length && (
              <p className="hint">
                등록된 광고 자리가 없습니다. 원본과 템플릿을 확인한 후 아래 항목을 체크해주세요.
              </p>
            )}
            <label className="check-line">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              원본과 광고 자리를 직접 확인했습니다.
            </label>
            <p className="hint">공통 자료에 등록한 프로젝트 폰트가 기본 적용됩니다.</p>
            <div className="info-box">
              현재 원고·템플릿·사용자 정책은 작업 스냅샷으로 보존됩니다. 이후 원고를 고쳐도 이
              작업의 원문은 바뀌지 않습니다.
            </div>
          </>
        )}
        <FormError message={error} />
        <div className="modal-actions">
          <button
            type="button"
            className="btn button"
            disabled={busy}
            onClick={() => (step ? (setStep((s) => s - 1), setError('')) : close())}
          >
            {step ? '이전' : '취소'}
          </button>
          {step < 2 ? (
            <button type="button" className="btn button primary" onClick={next}>
              다음
            </button>
          ) : (
            <button className="btn button primary" disabled={busy}>
              편집 작업 만들기
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}
