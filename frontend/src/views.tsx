import { AdSlotSwitches, adDefaults, pageGroups } from './AdSlotSwitches';
import { useEffect, useState, type ReactNode } from 'react';
import {
  ArrowUpRight,
  Download,
  FileText,
  FolderOpen,
  Image,
  Layers3,
  MoreHorizontal,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  WandSparkles,
} from 'lucide-react';
import {
  assetTypes,
  bytes,
  dateLabel,
  isActive,
  type Analysis,
  type Article,
  type ArticleList,
  type ArticleSort,
  type Asset,
  type Collection,
  type Job,
  type Policy,
  type Run,
  type Template,
} from './api/client';
import {
  AssetImage,
  Badge,
  DownloadFiles,
  Empty,
  Field,
  FormError,
  JsonViewer,
  useApi,
  useBlob,
} from './components';
import { jobIdentity } from './JobView';

export function JobCard({ job, open }: { job: Job; open: () => void }) {
  const identity = jobIdentity(job);
  const attempt =
    job.data.attempts.find((a) => a.number === job.data.accepted_attempt) ||
    job.data.attempts.filter((a) => a.status === 'succeeded').at(-1);
  const file = attempt?.files.find((f) => f.name === 'layout.png');
  const { url } = useBlob(file?.download_url);
  return (
    <button className="job-card card" onClick={open}>
      <div className="job-card-top">
        <span className="paper-icon">
          <FileText size={19} />
        </span>
        <Badge status={job.data.status} />
      </div>
      <div className="job-card-body">
        <div>
          <h3>
            {identity.issue}호 / {identity.printed_page}면
          </h3>
          <p>{identity.publication_date || dateLabel(job.updated_at)}</p>
        </div>
        <div className={`page-miniature ${url ? 'has-preview' : ''}`} aria-hidden="true">
          {url ? <img src={url} alt="" /> : <FileText size={28} strokeWidth={1.3} />}
        </div>
      </div>
      <div className="job-card-foot">
        <span>작업 열기</span>
        <span className="sr-only">
          {identity.section} · {job.data.attempts.length}회 시도
        </span>
      </div>
    </button>
  );
}

export function ArticlesView({
  project,
  articles,
  create,
  importArticles,
  nasImport,
  edit,
  run,
}: {
  project: string;
  articles: Collection<Article>;
  create: () => void;
  importArticles: () => void;
  nasImport?: ReactNode;
  edit: (article: Article) => void;
  run: Run;
}) {
  const api = useApi();
  const [query, setQuery] = useState('');
  const [issue, setIssue] = useState('');
  const [sort, setSort] = useState<ArticleSort>('registered');
  const [limit, setLimit] = useState(20);
  const [result, setResult] = useState<{ key: string; page: ArticleList }>();
  const [error, setError] = useState<{ key: string; message: string }>();
  const key = JSON.stringify([project, query, issue, sort]);
  const page = result?.key === key ? result.page : undefined;
  const message = error?.key === key ? error.message : '';
  const options = result?.page;
  const filtered = !!(query.trim() || issue);

  useEffect(() => {
    if (!project) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      api.listArticles(project, { query, issue, sort }, limit, controller.signal).then(
        (page) => {
          if (controller.signal.aborted) return;
          setResult({ key, page });
          setError(undefined);
        },
        (cause) => {
          if (!controller.signal.aborted) setError({ key, message: (cause as Error).message });
        },
      );
    }, 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [api, project, query, issue, sort, limit, key, articles]);
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>원고 보관함</h1>
        </div>
        <div className="heading-actions">
          <button className="btn button" onClick={importArticles}>
            <Upload size={17} />
            기사 ZIP 가져오기
          </button>
          <button className="btn button primary" onClick={create}>
            <Plus size={17} />새 원고 등록
          </button>
        </div>
      </div>
      {nasImport}
      <div className="list-toolbar">
        <strong>
          {filtered ? '검색 결과' : '전체 원고'}{' '}
          <span>{page?.total ?? (filtered ? '…' : articles.total)}</span>
        </strong>
        <div className="article-list-controls">
          <label className="search">
            <Search size={17} />
            <input
              aria-label="원고 검색"
              value={query}
              maxLength={256}
              onChange={(event) => {
                setQuery(event.target.value);
                setLimit(20);
              }}
              placeholder="원고 검색"
            />
          </label>
          <select
            aria-label="호수 필터"
            value={issue}
            onChange={(event) => {
              setIssue(event.target.value);
              setLimit(20);
            }}
          >
            <option value="">전체 호수</option>
            {options?.issues.map((number) => (
              <option key={number} value={number}>
                {number}호
              </option>
            ))}
            {(options?.has_unassigned || issue === 'unassigned') && (
              <option value="unassigned">호수 미지정</option>
            )}
          </select>
          <select
            aria-label="원고 정렬"
            value={sort}
            onChange={(event) => {
              setSort(event.target.value as ArticleSort);
              setLimit(20);
            }}
          >
            <option value="registered">등록 최신순</option>
            <option value="issue-desc">최신호 순</option>
            <option value="issue-asc">오래된호 순</option>
          </select>
        </div>
      </div>
      <FormError message={message} />
      {project && !page && !message ? (
        <p className="hint" role="status">
          원고 목록을 불러오는 중…
        </p>
      ) : page?.items.length ? (
        <div className="article-grid">
          {page.items.map((a) => (
            <article className="article-card" key={a.id}>
              <div className="article-topline">
                <span className="tag">
                  {a.data.importance === 'lead'
                    ? '주기사'
                    : a.data.importance === 'brief'
                      ? '짧은 기사'
                      : '기사'}
                </span>
                <button
                  className="icon-button"
                  aria-label={`${a.data.title} 삭제`}
                  onClick={() => {
                    if (
                      confirm('이 원고를 삭제할까요? 작업에서 참조 중인 원고는 삭제할 수 없습니다.')
                    )
                      void run(() => api.remove(a.id), '원고를 삭제했습니다.');
                  }}
                >
                  <Trash2 size={16} />
                </button>
              </div>
              <button className="article-open" onClick={() => edit(a)}>
                <h2>{a.data.title}</h2>
                {a.data.subtitle && <h3>{a.data.subtitle}</h3>}
                <p>{a.data.body.slice(0, 220)}</p>
              </button>
              <div className="article-meta">
                {a.data.nas_issue && <span>{a.data.nas_issue}호</span>}
                <span>{a.data.reporter || '기자명 미입력'}</span>
                <span>{a.data.body.length.toLocaleString()}자</span>
                <span>
                  <Image size={14} />
                  {a.data.photos?.length || 0}
                </span>
              </div>
              <button className="article-edit" onClick={() => edit(a)}>
                원고 확인·수정
              </button>
            </article>
          ))}
        </div>
      ) : (
        !message && (
          <Empty title={filtered ? '조건에 맞는 원고가 없습니다.' : '아직 등록된 원고가 없습니다.'}>
            {filtered
              ? '검색어나 호수 필터를 바꿔보세요.'
              : '기사·사진 폴더를 ZIP으로 올리거나 원고를 직접 입력하세요.'}
          </Empty>
        )
      )}
      {page && page.items.length < page.total && (
        <button
          className="load-more"
          disabled={!message && page.limit < limit}
          onClick={() => setLimit((current) => current + 20)}
        >
          원고 더 불러오기 ({page.items.length}/{page.total})
        </button>
      )}
    </>
  );
}

export function LibraryView({
  assets,
  templates,
  analyses,
  upload,
  uploadFonts,
  newTemplate,
  analyze,
  busy,
  importTemplate,
  run,
  more,
}: {
  assets: Collection<Asset>;
  templates: Collection<Template>;
  analyses: Collection<Analysis>;
  upload: () => void;
  uploadFonts: () => void;
  newTemplate: () => void;
  analyze: () => void;
  busy: boolean;
  importTemplate: (analysis: Analysis) => void;
  run: Run;
  more: (kind: 'asset' | 'template' | 'analysis') => void;
}) {
  const api = useApi();
  const [tab, setTab] = useState('assets');
  const [pageFilter, setPageFilter] = useState('all');
  const [filter, setFilter] = useState('all');
  const [json, setJson] = useState<{ title: string; path: string } | null>(null);
  const shown = assets.items.filter((a) => filter === 'all' || a.data.type === filter);
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>자료</h1>
        </div>
        <div className="heading-actions">
          <button className="btn button" onClick={uploadFonts}>
            공통 폰트 등록
          </button>
          <button className="btn button primary" onClick={upload}>
            <Upload size={17} />
            IDML · 패키지 ZIP 등록
          </button>
        </div>
      </div>
      <div className="tabs">
        <button className={tab === 'assets' ? 'active' : ''} onClick={() => setTab('assets')}>
          자료 <span>{assets.total}</span>
        </button>
        <button className={tab === 'templates' ? 'active' : ''} onClick={() => setTab('templates')}>
          템플릿 <span>{templates.total}</span>
        </button>
        <button className={tab === 'analysis' ? 'active' : ''} onClick={() => setTab('analysis')}>
          지면 처리 작업 <span>{analyses.total}</span>
        </button>
      </div>
      {tab === 'assets' && (
        <>
          <div className="list-toolbar">
            <select
              aria-label="자료 종류 필터"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="all">모든 자료</option>
              {Object.entries(assetTypes).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <div className="heading-actions">
              <button className="btn button" onClick={analyze}>
                <WandSparkles size={16} />
                분석·템플릿 생성
              </button>
            </div>
          </div>
          {shown.length ? (
            <div className="assets-grid">
              {shown.map((a) => (
                <article className="asset-card" key={a.id}>
                  <div className="asset-preview">
                    {a.data.type === 'photo' ? (
                      <AssetImage id={a.id} alt={a.data.original_name} />
                    ) : (
                      <>
                        <FileText size={32} strokeWidth={1.3} />
                        <span>{a.data.original_name.split('.').at(-1)?.toUpperCase()}</span>
                      </>
                    )}
                  </div>
                  <div className="asset-info">
                    <h3 title={a.data.original_name}>{a.data.original_name}</h3>
                    <p>
                      {assetTypes[a.data.type]} · {bytes(a.data.size)}
                    </p>
                    <div>
                      <button
                        className="text-button"
                        onClick={() =>
                          void run(() =>
                            api.download(`/api/assets/${a.id}/download`, a.data.original_name),
                          )
                        }
                      >
                        <Download size={14} />
                        다운로드
                      </button>
                      <button
                        className="icon-button"
                        aria-label={`${a.data.original_name} 삭제`}
                        onClick={() => {
                          if (confirm('이 자료를 삭제할까요? 참조 중인 자료는 삭제할 수 없습니다.'))
                            void run(() => api.remove(a.id), '자료를 삭제했습니다.');
                        }}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <Empty title="아직 등록된 자료가 없습니다.">
              원본 IDML, 사진, 참고 PDF 또는 외부 폰트를 업로드하세요.
            </Empty>
          )}
          {assets.items.length < assets.total && (
            <button className="load-more" onClick={() => more('asset')}>
              자료 더 불러오기 ({assets.items.length}/{assets.total})
            </button>
          )}
        </>
      )}
      {tab === 'templates' && (
        <>
          <div className="list-toolbar">
            <p className="hint">
              원본의 관찰은 가이드로 보존하고, 템플릿은 필요한 경우에만 추가합니다.
            </p>
            <button className="btn button" onClick={newTemplate}>
              <Plus size={16} />
              분석·템플릿 생성
            </button>
          </div>
          <Field label="면 번호별 템플릿">
            <select value={pageFilter} onChange={(e) => setPageFilter(e.target.value)}>
              <option value="all">모든 면 · 호수 구분 없음</option>
              {pageGroups(templates.items).map(([page]) => (
                <option key={page} value={page}>
                  {page ? `${page}면` : '면 번호 확인 필요'}
                </option>
              ))}
            </select>
          </Field>
          {templates.items.length ? (
            <div className="template-grid">
              {templates.items
                .filter(
                  (t) => pageFilter === 'all' || String(t.data.printed_page || 0) === pageFilter,
                )
                .sort((a, b) => (a.data.printed_page || 1000) - (b.data.printed_page || 1000))
                .map((t) => (
                  <article className="template-card" key={t.id}>
                    <div className="template-icon">
                      <Layers3 size={27} />
                    </div>
                    <div>
                      <h3>{t.data.name}</h3>
                      <p>
                        내부 페이지 {t.data.page_index || 0} · 광고 자리{' '}
                        {Object.keys(t.data.ad_slots || {}).length}곳
                      </p>
                      <p>
                        {String(
                          (t.data.observations?.page_library as { source_name?: string })
                            ?.source_name || '직접 등록',
                        )}
                      </p>
                      <details open>
                        <summary>광고 설정</summary>
                        <AdSlotSwitches
                          template={t}
                          values={adDefaults(t)}
                          disabled={busy}
                          change={(key, enabled) =>
                            void run(
                              () =>
                                api.send(
                                  `/api/templates/${t.id}/ads`,
                                  {
                                    expected_version: t.version,
                                    enabled: { ...adDefaults(t), [key]: enabled },
                                  },
                                  'PUT',
                                ),
                              '광고 자리 사용 설정을 저장했습니다.',
                            )
                          }
                        />
                        {t.data.guide && (
                          <details>
                            <summary>분석 가이드</summary>
                            <p className="preserve-text">{t.data.guide}</p>
                          </details>
                        )}
                      </details>
                    </div>
                    <button
                      className="icon-button"
                      aria-label={`${t.data.name} 삭제`}
                      onClick={() => {
                        if (confirm('이 템플릿을 삭제할까요?'))
                          void run(() => api.remove(t.id), '템플릿을 삭제했습니다.');
                      }}
                    >
                      <Trash2 size={16} />
                    </button>
                  </article>
                ))}
            </div>
          ) : (
            <Empty
              title="편집 템플릿을 준비해주세요."
              action={
                <button className="btn button" onClick={newTemplate}>
                  <Plus size={15} />
                  분석·템플릿 생성
                </button>
              }
            >
              지면을 업로드하면 분석과 면별 템플릿 생성을 자동으로 시작합니다.
            </Empty>
          )}
          {templates.items.length < templates.total && (
            <button className="load-more" onClick={() => more('template')}>
              템플릿 더 불러오기
            </button>
          )}
        </>
      )}
      {tab === 'analysis' && (
        <>
          {analyses.items.length ? (
            <div className="analysis-list">
              {analyses.items.map((a) => {
                const extract = !!a.data.snapshot.extract_template;
                const prepared = !!a.data.snapshot.prepare_pages;
                const files = a.data.files || [];
                return (
                  <article className="analysis-card" key={a.id}>
                    <div className="section-heading">
                      <div>
                        <h3>
                          {prepared
                            ? '지면 분석·면별 템플릿 생성'
                            : extract
                              ? '이전 템플릿 추출 작업'
                              : '이전 원본 분석 작업'}
                        </h3>
                        <p>
                          {dateLabel(a.created_at)} · {a.id.slice(0, 8)}
                        </p>
                      </div>
                      <Badge
                        status={a.data.status}
                        label={
                          a.data.status === 'succeeded'
                            ? '완료'
                            : a.data.status === 'running'
                              ? '분석 중'
                              : undefined
                        }
                      />
                    </div>
                    {a.data.error && <div className="error-banner">{a.data.error}</div>}
                    {isActive(a.data.status) && (
                      <button
                        className="text-button"
                        onClick={() =>
                          void run(
                            () => api.send(`/api/resources/${a.id}/cancel`),
                            '취소를 요청했습니다.',
                          )
                        }
                      >
                        작업 취소
                      </button>
                    )}
                    {prepared && a.data.status === 'succeeded' && (
                      <p className="hint">
                        면별 분석과 템플릿 등록을 완료했습니다. 템플릿 탭에서 확인하세요.
                      </p>
                    )}
                    <DownloadFiles files={files} run={run} />
                    <div className="heading-actions">
                      {files
                        .filter((f) => f.name.startsWith('structure-'))
                        .map((f) => (
                          <button
                            className="btn button small"
                            key={f.name}
                            onClick={() =>
                              setJson({
                                title: '기사 연결·클리핑·구분선 관찰',
                                path: f.download_url,
                              })
                            }
                          >
                            구조 관찰 보기
                          </button>
                        ))}
                      {extract && a.data.status === 'succeeded' && (
                        <button
                          className="btn button primary small"
                          onClick={() => importTemplate(a)}
                        >
                          추출 결과를 템플릿으로 등록
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <Empty title="분석·추출 작업이 없습니다.">
              지면을 업로드하면 분석과 면별 템플릿 생성을 함께 시작합니다.
            </Empty>
          )}
          {analyses.items.length < analyses.total && (
            <button className="load-more" onClick={() => more('analysis')}>
              작업 더 불러오기
            </button>
          )}
        </>
      )}
      {json && <JsonViewer {...json} close={() => setJson(null)} />}
    </>
  );
}

export function PolicyView({
  policy,
  project,
  run,
  busy,
  onDirty,
}: {
  policy: Policy;
  project: string;
  run: Run;
  busy: boolean;
  onDirty: (value: boolean) => void;
}) {
  const api = useApi();
  const [text, setText] = useState(policy.data.text);
  const [version, setVersion] = useState(policy.version);
  const [exceptions, setExceptions] = useState(
    Object.entries(policy.data.page_exceptions || {}).map(([page, rules]) => ({
      page,
      text: rules.join('\n'),
    })),
  );
  const [error, setError] = useState('');
  const lines = (value: string) =>
    value
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s && !s.startsWith('#'));
  const dirty =
    text !== policy.data.text ||
    JSON.stringify(exceptions) !==
      JSON.stringify(
        Object.entries(policy.data.page_exceptions || {}).map(([page, rules]) => ({
          page,
          text: rules.join('\n'),
        })),
      );
  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>편집 규칙</h1>
        </div>
        <span className="policy-origin">
          <ShieldCheck size={16} />
          {policy.data.origin === 'user_authored_file'
            ? '사용자 규칙 파일'
            : policy.version
              ? `프로젝트 정책 v${policy.version}`
              : '정책 미등록'}
        </span>
      </div>
      <form
        className="policy-layout"
        onSubmit={(e) => {
          e.preventDefault();
          setError('');
          if (
            exceptions.some((p) => !/^\d+$/.test(p.page) || Number(p.page) < 1) ||
            new Set(exceptions.map((p) => String(Number(p.page)))).size !== exceptions.length
          ) {
            setError('면 번호는 1 이상의 숫자로, 중복 없이 입력해주세요.');
            return;
          }
          void run(async () => {
            const saved = await api.send<Policy>(
              `/api/projects/${project}/policy`,
              {
                expected_version: version,
                text,
                page_exceptions: Object.fromEntries(
                  exceptions.map((p) => [String(Number(p.page)), lines(p.text)]),
                ),
              },
              'PUT',
            );
            setVersion(saved.version);
          }, '사용자가 작성한 프로젝트 정책을 저장했습니다.');
        }}
      >
        <section className="policy-editor">
          <div className="section-heading">
            <h2>사용자 전역 규칙</h2>
            <span>{lines(text).length}개 규칙</span>
          </div>
          <textarea
            className="policy-text"
            aria-label="사용자 전역 규칙"
            rows={Math.max(1, Math.min(15, text.split('\n').length))}
            maxLength={262_144}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="이 신문에 적용할 사용자 규칙을 한 줄씩 입력하세요."
          />
          <div className="section-heading">
            <h2>승인한 면별 예외</h2>
            <button
              type="button"
              className="btn button small"
              onClick={() => setExceptions((p) => [...p, { page: '', text: '' }])}
            >
              <Plus size={14} />
              예외 추가
            </button>
          </div>
          {exceptions.map((p, i) => (
            <div className="exception-row" key={i}>
              <Field label="실제 면 번호">
                <input
                  required
                  type="number"
                  min={1}
                  max={999}
                  value={p.page}
                  onChange={(e) =>
                    setExceptions((prev) =>
                      prev.map((v, n) => (n === i ? { ...v, page: e.target.value } : v)),
                    )
                  }
                />
              </Field>
              <Field label="승인한 예외 (한 줄에 하나)">
                <textarea
                  rows={3}
                  value={p.text}
                  onChange={(e) =>
                    setExceptions((prev) =>
                      prev.map((v, n) => (n === i ? { ...v, text: e.target.value } : v)),
                    )
                  }
                />
              </Field>
              <button
                type="button"
                className="icon-button"
                aria-label={`면별 예외 ${i + 1} 삭제`}
                onClick={() => setExceptions((prev) => prev.filter((_, n) => n !== i))}
              >
                <Trash2 size={17} />
              </button>
            </div>
          ))}
          {version !== policy.version && (
            <div className="info-box">
              서버 정책이 변경되었습니다. 현재 입력을 유지하고 있습니다. 저장 시 버전을 확인하세요.{' '}
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  if (!dirty || confirm('현재 입력 대신 서버 정책을 불러올까요?')) {
                    setText(policy.data.text);
                    setExceptions(
                      Object.entries(policy.data.page_exceptions || {}).map(([page, rules]) => ({
                        page,
                        text: rules.join('\n'),
                      })),
                    );
                    setVersion(policy.version);
                  }
                }}
              >
                서버 정책 다시 불러오기
              </button>
            </div>
          )}
          <FormError message={error} />
          <div className="policy-actions">
            <span>{dirty ? '저장하지 않은 변경사항' : '서버 정책과 같습니다.'}</span>
            <button className="btn button primary" disabled={busy || !dirty}>
              프로젝트 정책으로 저장
            </button>
          </div>
        </section>
        <details className="policy-help">
          <summary>편집 규칙 작성 안내</summary>
          <aside className="policy-explainer">
            <ShieldCheck size={26} />
            <h3>규칙과 관찰을 구분합니다.</h3>
            <p>
              이곳의 내용은 사용자가 직접 작성한 정책입니다. 원본에서 분석한 서식이나 배치 사례는
              자료·템플릿에서 확인합니다.
            </p>
            <hr />
            <h4>작업마다 보존</h4>
            <p>정책을 바꿔도 이미 만든 편집 작업의 스냅샷은 바뀌지 않습니다.</p>
            <h4>PDF에서 확인</h4>
            <p>
              자연어 규칙은 자동 검사만으로 통과 처리하지 않습니다. 검수할 때 근거를 직접
              기록하세요.
            </p>
            <h4>원본 파일 보존</h4>
            <p>
              저장은 프로젝트의 정책 버전을 만듭니다. 서버의 원래 규칙 파일을 자동 수정하지
              않습니다.
            </p>
          </aside>
        </details>
      </form>
    </>
  );
}
