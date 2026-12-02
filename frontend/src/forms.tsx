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
import { AdSlotSwitches, adDefaults, pageGroups } from './AdSlotSwitches';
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
        {['source', 'template'].includes(type) && (
          <p className="hint">
            IDML 파일이나 기존 패키지 ZIP을 그대로 올리세요. 패키지 폴더 안의 IDML 한 개와 Links/,
            Document Fonts/를 함께 읽습니다. INDD만 있는 패키지는 IDML도 포함해주세요. 업로드 후
            모든 면을 분석하고 면 번호별 템플릿과 광고 자리를 자동 생성합니다.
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

export function TemplateEditor({
  project,
  assets,
  initialAsset,
  close,
  run,
  busy,
}: Common & { project: string; assets: Asset[]; initialAsset?: string }) {
  return (
    <AnalysisDialog
      project={project}
      assets={assets}
      initialSource={initialAsset}
      close={close}
      run={run}
      busy={busy}
    />
  );
}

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
  const [autoReview, setAutoReview] = useState(true);
  const [maxAutoAttempts, setMaxAutoAttempts] = useState(3);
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
  useEffect(() => {
    if (!template) return;
    setAds(
      Object.fromEntries(
        Object.entries(adDefaults(template)).map(([key, value]) => [key, value ? 'yes' : 'no']),
      ),
    );
    if (template.data.printed_page)
      setIdentity((value) => ({ ...value, printed_page: String(template.data.printed_page) }));
  }, [templateId, template?.version]);
  const defaults = defaultTemplates(shared);
  async function selectDefault(id: string, index: number) {
    setPreparingTemplate(true);
    setError('');
    try {
      await run(async () => {
        const source = await api.send<Asset>(`/api/projects/${project}/shared-sources/${id}`);
        const initial = await api.send<Analysis>(`/api/projects/${project}/page-preparations`, {
          source_asset_id: source.id,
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
        if (analysis.data.status !== 'succeeded')
          throw new Error(analysis.data.error || '기본 템플릿을 준비하지 못했습니다.');
        const prepared = analysis.data.result?.templates as
          { template_id: string; source_page_index: number }[] | undefined;
        const match = prepared?.find((t) => t.source_page_index === index);
        if (!match) throw new Error('해당 면의 템플릿을 찾지 못했습니다.');
        const result = await api.get<Template>(`/api/templates/${match.template_id}`);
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
        auto_review: autoReview,
        max_auto_attempts: maxAutoAttempts,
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
      title="새 지면 만들기"
      className="modal-wizard"
      close={close}
      wide
      dirty={!!templateId || selected.length > 0}
    >
      <details className="wizard-context">
        <summary>
          {step + 1}/3 · {['지면·템플릿', '원고·사진', '광고·최종 확인'][step]}
        </summary>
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
      </details>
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
                    const [, id, index] = value.split(':');
                    void selectDefault(id, Number(index));
                  }
                }}
              >
                <option value="">템플릿 선택</option>
                {defaults.length > 0 && (
                  <optgroup label="공용 기본 지면">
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
                {pageGroups(templates).map(([page, items]) => (
                  <optgroup key={page} label={page ? `${page}면` : '면 번호 확인 필요 · 직접 등록'}>
                    {items.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.data.name} ·{' '}
                        {String(
                          (t.data.observations?.page_library as { source_name?: string })
                            ?.source_name || '직접 등록',
                        )}
                      </option>
                    ))}
                  </optgroup>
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
                공용 지면을 분석해 면별 템플릿과 광고 자리를 만듭니다. 광고와 고정 요소는 자동
                보장되지 않으므로 확인해 주세요.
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
            {template && (
              <AdSlotSwitches
                template={template}
                values={Object.fromEntries(
                  Object.keys(template.data.ad_slots || {}).map((key) => [key, ads[key] === 'yes']),
                )}
                disabled={busy}
                change={(key, enabled) =>
                  setAds((value) => ({ ...value, [key]: enabled ? 'yes' : 'no' }))
                }
              />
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
            <label className="check-line">
              <input
                type="checkbox"
                checked={autoReview}
                onChange={(e) => setAutoReview(e.target.checked)}
              />
              AI가 출력 PDF를 보고 배치를 반복 수정합니다.
            </label>
            {autoReview && (
              <Field label="최대 편집 시도">
                <select
                  value={maxAutoAttempts}
                  onChange={(e) => setMaxAutoAttempts(Number(e.target.value))}
                >
                  {[1, 2, 3, 4, 5].map((value) => (
                    <option key={value} value={value}>
                      {value}회
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <p className="hint">
              AI 자동 배치에 적용되며 연결된 모델 API를 추가로 사용합니다. 각 시도의 PDF와 수정
              근거를 보존합니다.
            </p>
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
