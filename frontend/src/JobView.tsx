import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  Columns2,
  Cpu,
  Download,
  FileCheck2,
  FileText,
  GitBranch,
  Image,
  Layers,
  LoaderCircle,
  Maximize2,
  Minus,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
  Upload,
  Wand2,
  XCircle,
} from 'lucide-react';
import {
  dateLabel,
  isActive,
  reviewLabels,
  statuses,
  type Article,
  type Attempt,
  type Capabilities,
  type Job,
  type Run,
  type Schema,
} from './api/client';
import {
  Badge,
  DownloadFiles,
  Empty,
  Field,
  FormError,
  JsonViewer,
  useApi,
  useBlob,
} from './components';
import { WebArticlePreview } from './WebArticlePreview';

type QA = {
  source_text_preserved?: boolean;
  export_reopened?: boolean;
  overset_stories?: number[];
  missing_font_families?: string[];
  policy?: { key: string; text: string; status: string }[];
  required_review_keys?: string[];
  preflight?: {
    errors?: number;
    warnings?: number;
    issues?: { message: string; severity: string }[];
  };
};

type Identity = {
  issue: number;
  printed_page: number;
  section: string;
  publication_date: string;
  instructions?: string;
  ads?: Record<string, boolean>;
  photos?: {
    article_id: string;
    decision: string;
    asset_ids: string[];
    reason?: string;
  }[];
};

type SnapshotData = {
  request: Identity;
  articles?: Article[];
  template?: {
    id: string;
    data: {
      name: string;
      page_index?: number;
      ad_slots?: Record<string, { x: number; y: number; width: number; height: number }>;
    };
  };
  policy?: {
    rules?: string[];
    page_exceptions?: Record<string, string[]>;
  };
  fonts?: {
    id: string;
    data: { original_name?: string; entry?: string };
  }[];
};

type RevisionEntry = {
  base_attempt?: number | null;
  request?: string;
};

export function jobIdentity(job: Job): Identity {
  return (job.data.snapshot as { request: Identity }).request;
}

function summarizePlan(
  attempt: Attempt | undefined,
  revisions: RevisionEntry[],
  articleCount: number,
): string {
  if (!attempt) return '아직 제출된 배치 계획이 없습니다.';
  const plan = attempt.plan as Record<string, unknown> | undefined;
  if (plan) {
    for (const key of ['summary', 'rationale', 'explanation', 'description', 'notes']) {
      const val = plan[key];
      if (typeof val === 'string' && val.trim()) return val.trim();
    }
    const keys = Object.keys(plan).filter((k) => k !== 'expected_version');
    const placements = Array.isArray(plan.placements)
      ? plan.placements.length
      : Array.isArray(plan.stories)
        ? plan.stories.length
        : Array.isArray(plan.frames)
          ? plan.frames.length
          : null;
    if (placements !== null) {
      return `원고 ${articleCount}건 대상 총 ${placements}개 프레임 배치 계획이 수립되었습니다.`;
    }
    if (keys.length > 0) {
      return `계획 필드(${keys.slice(0, 4).join(', ')}) 기반으로 지면 조판이 실행되었습니다.`;
    }
  }
  const rev = revisions[attempt.number - 2];
  if (rev?.request) {
    const prefix = rev.base_attempt ? `Run #${rev.base_attempt}에서 분기: ` : '초기 템플릿 기준: ';
    return `${prefix}"${rev.request.slice(0, 90)}${rev.request.length > 90 ? '…' : ''}"`;
  }
  return `원고 ${articleCount}건 및 지면 규격에 맞춘 ${attempt.number}회차 자동 조판 실행 결과입니다.`;
}

export function JobView({
  job,
  caps,
  run,
  busy,
  back,
  onDirty,
  connectModel,
}: {
  job: Job;
  caps: Capabilities | null;
  run: Run;
  busy: boolean;
  back: () => void;
  onDirty: (dirty: boolean) => void;
  connectModel: () => void;
}) {
  const api = useApi();
  const [number, setNumber] = useState(0);
  const [compareNumber, setCompareNumber] = useState(0);
  const [mode, setMode] = useState<'image' | 'compare' | 'pdf'>('image');
  const [zoom, setZoom] = useState(85);
  const [page, setPage] = useState(0);
  const [json, setJson] = useState<{ title: string; path: string } | null>(null);
  const [reviewDirty, setReviewDirty] = useState(false);
  const [binderOpen, setBinderOpen] = useState(false);
  const [injectedPrompt, setInjectedPrompt] = useState<{ text: string; seq: number } | null>(null);
  const revisionRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    onDirty(reviewDirty);
    return () => onDirty(false);
  }, [reviewDirty, onDirty]);

  const attempts = job.data.attempts;
  const snapshot = job.data.snapshot as SnapshotData;
  const identity = snapshot.request;
  const snapshotArticles = snapshot.articles || [];
  const templateData = snapshot.template?.data;
  const adSlots = templateData?.ad_slots || {};
  const policyRules = snapshot.policy?.rules || [];
  const pageExceptions = snapshot.policy?.page_exceptions?.[String(identity.printed_page)] || [];
  const revisions = (job.data.revision_requests || []) as RevisionEntry[];

  const fallback =
    job.data.accepted_attempt ||
    attempts.filter((a) => a.status === 'succeeded').at(-1)?.number ||
    attempts.at(-1)?.number ||
    0;
  const selected = attempts.find((a) => a.number === (number || fallback));

  const otherAttempts = attempts.filter((a) => a.number !== selected?.number);
  const defaultCompare =
    otherAttempts.filter((a) => a.status === 'succeeded').at(-1)?.number ||
    otherAttempts.at(-1)?.number ||
    selected?.number ||
    0;
  const compared = attempts.find((a) => a.number === (compareNumber || defaultCompare));

  const pngs = (selected?.files || [])
    .filter((f) => /^pdf-page-.*\.png$/.test(f.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const image = pngs[page] || pngs[0] || selected?.files.find((f) => f.name === 'layout.png');
  const pdf = selected?.files.find((f) => f.name === 'layout.pdf');
  const blob = useBlob(mode === 'pdf' ? pdf?.download_url : image?.download_url);

  const comparePngs = (compared?.files || [])
    .filter((f) => /^pdf-page-.*\.png$/.test(f.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const compareImage =
    comparePngs[page] || comparePngs[0] || compared?.files.find((f) => f.name === 'layout.png');
  const compareBlob = useBlob(mode === 'compare' ? compareImage?.download_url : undefined);

  useEffect(() => {
    setPage(0);
    setMode((prev) => (prev === 'compare' && attempts.length > 1 ? 'compare' : 'image'));
  }, [number, job.id, attempts.length]);

  const active = isActive(job.data.status);
  const accepted = job.data.status === 'accepted';
  const final = job.data.final as { download_url: string } | undefined;

  const selectAttempt = (targetNumber: number) => {
    if (targetNumber === selected?.number) return;
    if (!reviewDirty || confirm('저장하지 않은 검수 내용이 있습니다. 다른 시도를 볼까요?')) {
      setNumber(targetNumber);
    }
  };

  const handleClickToFix = (instruction: string) => {
    setInjectedPrompt((prev) => ({ text: instruction, seq: (prev?.seq || 0) + 1 }));
    setTimeout(() => {
      revisionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      revisionRef.current?.querySelector('textarea')?.focus();
    }, 60);
  };

  // 4-step workflow stage determination
  const pipelineStep = accepted
    ? 4
    : attempts.some((a) => a.status === 'succeeded' || a.status === 'failed') && !active
      ? 3
      : 2;

  const selectedQa = (selected?.qa || {}) as QA;
  const comparedQa = (compared?.qa || {}) as QA;
  const automatic = job.data.auto_review as {
    status?: string;
    attempt?: number;
    error?: string;
  } | null;
  const automaticLabels: Record<string, string> = {
    reviewing: 'PDF를 보고 있습니다',
    revising: '배치를 수정하고 있습니다',
    rendering: '수정한 지면을 렌더링하고 있습니다',
    complete: 'AI PDF 검토 완료',
    limit_reached: '자동 수정 한도에 도달했습니다',
    failed: '자동 검토가 중단됐습니다',
    awaiting_input: '자동 수정에 필요한 답변을 기다립니다',
    cancelled: '자동 검토가 취소됐습니다',
  };
  const visualReview = selected?.visual_review as {
    summary?: string;
    findings?: {
      category: string;
      severity: string;
      page: number;
      evidence: string;
      instruction: string;
    }[];
    limitations?: string[];
  } | null;

  return (
    <div className="job-view studio-workbench">
      {/* Studio Top Header + 4-Step Linear Pipeline Bar */}
      <div className="studio-header">
        <div className="page-heading compact">
          <div>
            <button className="back-link" onClick={back}>
              <ChevronLeft size={16} />
              편집실
            </button>
            <h1>
              {identity.issue}호 <span className="muted">/</span> {identity.printed_page}면{' '}
              <small>{identity.section}</small>
            </h1>
            <p>
              {identity.publication_date} 발행 · {dateLabel(job.created_at)} 생성
              {templateData?.name ? ` · 템플릿: ${templateData.name}` : ''}
            </p>
          </div>
          <div className="heading-actions">
            <Badge status={job.data.status} />
            {automatic?.status && (
              <span className="status-chip info" role="status">
                {automatic.attempt}차 · {automaticLabels[automatic.status] || automatic.status}
              </span>
            )}
            {accepted && <WebArticlePreview job={job} disabled={busy} />}
            {['awaiting_plan', 'awaiting_input', 'queued', 'running'].includes(job.data.status) && (
              <button
                className="btn button"
                disabled={busy}
                onClick={() =>
                  void run(
                    () => api.send(`/api/resources/${job.id}/cancel`),
                    '취소를 요청했습니다.',
                  )
                }
              >
                <Square size={14} />
                작업 취소
              </button>
            )}
            {accepted && final && (
              <button
                className="btn button primary"
                disabled={busy}
                onClick={() =>
                  void run(() =>
                    api.download(
                      final.download_url,
                      `${identity.issue}호_${identity.printed_page}면.zip`,
                    ),
                  )
                }
              >
                <Download size={16} />
                최종본 다운로드
              </button>
            )}
          </div>
        </div>

        {/* 4-Step End-to-End Pipeline Pill Bar */}
        <details className="studio-details">
          <summary>작업 정보 · 지면 제작 단계</summary>
          <ol className="studio-pipeline" aria-label="지면 조판 파이프라인 단계">
            {[
              {
                step: 1,
                key: 'Assemble',
                label: '재료 구성',
                sub: `기사 ${snapshotArticles.length}건 고정`,
              },
              {
                step: 2,
                key: 'Compose',
                label: 'AI 조판 실행',
                sub: active ? '렌더링 진행 중' : `시도 ${attempts.length}/5회`,
              },
              {
                step: 3,
                key: 'Inspect & Refine',
                label: '검수 및 다회차 수정',
                sub: selected ? `Run #${selected.number} 검토` : '결과 대기',
              },
              {
                step: 4,
                key: 'Sign-off',
                label: '채택 및 패키징',
                sub: accepted ? `Run #${job.data.accepted_attempt} 채택됨` : '승인 게이트',
              },
            ].map((item) => {
              const state =
                item.step < pipelineStep
                  ? 'done'
                  : item.step === pipelineStep
                    ? 'current'
                    : 'upcoming';
              return (
                <li key={item.key} className={`pipeline-step ${state}`}>
                  <span className="pipeline-step-num">
                    {state === 'done' ? <Check size={12} /> : item.step}
                  </span>
                  <div className="pipeline-step-text">
                    <strong>
                      <span className="pipeline-en">{item.key}</span> · {item.label}
                    </strong>
                    <small>{item.sub}</small>
                  </div>
                </li>
              );
            })}
          </ol>
        </details>
      </div>

      {job.data.error && (
        <div
          role={accepted ? 'note' : 'alert'}
          className={`error-banner ${accepted ? 'historical-error' : ''}`}
        >
          <AlertCircle size={19} />
          <span>
            {accepted
              ? `이전 시도 ${attempts.at(-1)?.number}의 실행 기록 · ${job.data.error} · 최종본은 검토한 시도 ${job.data.accepted_attempt}입니다.`
              : `시도 ${attempts.at(-1)?.number || ''} 실패 · ${job.data.error}`}
          </span>
        </div>
      )}

      {job.data.status === 'awaiting_plan' && (
        <PlanPanel
          job={job}
          configured={!!caps?.model.configured}
          run={run}
          busy={busy}
          connectModel={connectModel}
        />
      )}
      {job.data.status === 'awaiting_input' && <Questions job={job} run={run} busy={busy} />}
      {active && (
        <div className="progress-banner">
          <LoaderCircle className="spin" size={19} />
          <div>
            <strong>
              {job.data.status === 'queued'
                ? '편집 순서를 기다리고 있습니다.'
                : job.data.status === 'cancelling'
                  ? '작업을 취소하고 있습니다.'
                  : '편집 결과와 PDF를 만들고 있습니다.'}
            </strong>
            <span>완료되면 이 화면에 결과가 표시됩니다. 실패한 시도도 기록에 남습니다.</span>
          </div>
        </div>
      )}

      {/* 3-Panel Unified Studio Layout: LEFT Binder | CENTER Canvas Stage | RIGHT Co-pilot & Inspector */}
      <div className={`review-layout workbench-3col ${binderOpen ? '' : 'binder-collapsed'}`}>
        {/* LEFT PANEL: Source & Asset Binder */}
        {binderOpen && (
          <aside className="source-binder" aria-label="소스 및 에셋 바인더">
            <div className="panel-title">
              <Layers size={16} />
              <h2>소스 바인더</h2>
              <span>스냅샷</span>
            </div>

            <div className="binder-body">
              {/* Article Pool Section */}
              <div className="binder-section">
                <div className="binder-section-head">
                  <span>원고 풀</span>
                  <span className="count-badge">{snapshotArticles.length}</span>
                </div>
                {snapshotArticles.length > 0 ? (
                  <ul className="binder-list">
                    {snapshotArticles.map((article, idx) => {
                      const photoDecision = identity.photos?.find(
                        (p) => p.article_id.replaceAll('-', '') === article.id.replaceAll('-', ''),
                      );
                      const usedPhotoCount =
                        photoDecision?.decision === 'use'
                          ? photoDecision.asset_ids?.length || 0
                          : 0;
                      const roleLabel =
                        article.data.importance === 'lead'
                          ? '톱기사'
                          : article.data.importance === 'brief'
                            ? '단신'
                            : '기사';
                      return (
                        <li key={article.id} className="binder-card">
                          <div className="binder-card-top">
                            <span className={`binder-tag ${article.data.importance || 'normal'}`}>
                              {roleLabel} #{idx + 1}
                            </span>
                            <span className="stat-mono">
                              {article.data.body.length.toLocaleString()}자
                            </span>
                          </div>
                          <strong className="binder-card-title">{article.data.title}</strong>
                          <div className="binder-card-meta">
                            <span>{article.data.reporter || '기자 미상'}</span>
                            <span>
                              {usedPhotoCount > 0 ? (
                                <>
                                  <Image size={11} /> 사진 {usedPhotoCount}장
                                </>
                              ) : (
                                '사진 생략'
                              )}
                            </span>
                          </div>
                          {!accepted && attempts.length > 0 && (
                            <button
                              type="button"
                              className="binder-quick-action"
                              onClick={() =>
                                handleClickToFix(
                                  `"${article.data.title}" 기사의 분량·단 배치를 조정해주세요: `,
                                )
                              }
                            >
                              <Wand2 size={11} />이 기사 수정 지시
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="binder-empty">배정된 원고 정보가 없습니다.</p>
                )}
              </div>

              {/* Ad Slots Section */}
              <div className="binder-section">
                <div className="binder-section-head">
                  <span>광고 슬롯</span>
                  <span className="count-badge">{Object.keys(adSlots).length}</span>
                </div>
                {Object.keys(adSlots).length > 0 ? (
                  <ul className="binder-list">
                    {Object.entries(adSlots).map(([slotKey, rect]) => {
                      const hasAd = identity.ads?.[slotKey];
                      return (
                        <li key={slotKey} className="binder-slot-row">
                          <div>
                            <strong>{slotKey}</strong>
                            <small className="stat-mono">
                              {Math.round(rect.width)}×{Math.round(rect.height)}pt
                            </small>
                          </div>
                          <span className={`status-chip ${hasAd ? 'info' : 'muted'}`}>
                            {hasAd ? '광고 확정' : '기사 확장'}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="binder-empty">광고 슬롯 없음 (전면 기사 지면)</p>
                )}
              </div>

              {/* Style / Policy / Instructions Section */}
              <div className="binder-section">
                <div className="binder-section-head">
                  <span>스타일 & 정책</span>
                  <span className="count-badge">{policyRules.length + pageExceptions.length}</span>
                </div>
                <div className="binder-policy-box">
                  <div className="binder-policy-row">
                    <BookOpen size={13} />
                    <span>템플릿: {templateData?.name || '기본 템플릿'}</span>
                  </div>
                  <div className="binder-policy-row">
                    <ShieldCheck size={13} />
                    <span>
                      전역 규칙 {policyRules.length}건 · {identity.printed_page}면 예외{' '}
                      {pageExceptions.length}건
                    </span>
                  </div>
                  {identity.instructions && (
                    <p className="binder-instruction-note">“{identity.instructions}”</p>
                  )}
                </div>
              </div>
            </div>
          </aside>
        )}

        {/* CENTER PANEL: Canvas Stage & Visual Diff */}
        <section className="preview-panel canvas-stage">
          {/* Explainable AI Plan Briefing Strip */}
          {selected && (
            <div className="ai-briefing-bar">
              <div className="ai-briefing-icon">
                <Sparkles size={15} />
              </div>
              <div className="ai-briefing-copy">
                <div className="ai-briefing-title">
                  <strong>AI 조판 요약 (Run #{selected.number})</strong>
                  {job.data.base_attempt && (
                    <span className="fork-pill">
                      <GitBranch size={11} /> Run #{job.data.base_attempt} 기반 분기
                    </span>
                  )}
                </div>
                <p>{summarizePlan(selected, revisions, snapshotArticles.length)}</p>
              </div>
            </div>
          )}

          {automatic?.error && (
            <div className="info-box" role="alert">
              {automatic.error} 생성된 PDF는 아래에서 확인할 수 있습니다.
            </div>
          )}
          {visualReview && (
            <details className="info-box">
              <summary>시도 {selected?.number} · AI PDF 검토 근거</summary>
              <p>{visualReview.summary}</p>
              {visualReview.findings?.map((finding, index) => (
                <div key={index}>
                  <strong>
                    PDF {finding.page}쪽 ·{' '}
                    {finding.severity === 'blocking'
                      ? '수정 필요'
                      : finding.severity === 'issue'
                        ? '문제 발견'
                        : '개선 제안'}
                  </strong>
                  <p>{finding.evidence}</p>
                  <p>{finding.instruction}</p>
                </div>
              ))}
              {visualReview.limitations?.map((value, index) => (
                <p key={index}>{value}</p>
              ))}
              <p className="hint">
                모델의 시각 검토 기록입니다. 최종 PDF 확인과 채택은 직접 진행해주세요.
              </p>
            </details>
          )}
          <div className="preview-toolbar">
            <div className="toolbar-group">
              <button
                type="button"
                className={`toolbar-button binder-toggle-chip ${binderOpen ? 'active' : ''}`}
                aria-label={binderOpen ? '소스 바인더 접기' : '소스 바인더 열기'}
                aria-expanded={binderOpen}
                onClick={() => setBinderOpen((v) => !v)}
              >
                {binderOpen ? <PanelLeftClose size={14} /> : <PanelLeftOpen size={14} />}
                <span>소스 바인더</span>
              </button>
              <FileText size={17} />
              <strong>출력 지면</strong>
              {attempts.length > 0 && (
                <select
                  aria-label="검토할 시도"
                  value={selected?.number || ''}
                  onChange={(e) => selectAttempt(Number(e.target.value))}
                >
                  {attempts.map((a) => (
                    <option key={a.number} value={a.number}>
                      시도 {a.number} ·{' '}
                      {a.number === job.data.accepted_attempt ? '채택됨' : statuses[a.status]}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="toolbar-group">
              {pdf && (
                <button
                  className="icon-button"
                  aria-label="출력 PDF 다운로드"
                  onClick={() =>
                    void run(() =>
                      api.download(
                        pdf.download_url,
                        `${identity.issue}호_${identity.printed_page}면.pdf`,
                      ),
                    )
                  }
                >
                  <Download size={16} />
                </button>
              )}
              <button
                className={`toolbar-button ${mode === 'image' ? 'active' : ''}`}
                onClick={() => setMode('image')}
              >
                미리보기
              </button>
              {attempts.length > 1 && (
                <button
                  className={`toolbar-button ${mode === 'compare' ? 'active' : ''}`}
                  onClick={() => setMode('compare')}
                >
                  <Columns2 size={13} /> 2-Up 비교
                </button>
              )}
              <button
                className={`toolbar-button ${mode === 'pdf' ? 'active' : ''}`}
                onClick={() => setMode('pdf')}
              >
                PDF 원본
              </button>
            </div>
          </div>

          {/* 2-Up Compare Sub-bar when in compare mode */}
          {mode === 'compare' && attempts.length > 1 && (
            <div className="compare-subbar">
              <div className="compare-selector">
                <span>비교 기준 (Left):</span>
                <select
                  aria-label="비교 기준 시도"
                  value={compared?.number || ''}
                  onChange={(e) => setCompareNumber(Number(e.target.value))}
                >
                  {attempts.map((a) => (
                    <option key={a.number} value={a.number}>
                      Run #{a.number} ({statuses[a.status]})
                    </option>
                  ))}
                </select>
              </div>
              <div className="compare-delta-badges">
                <span className="delta-chip">
                  글 넘침: {comparedQa.overset_stories?.length ?? 0}건 →{' '}
                  <strong>{selectedQa.overset_stories?.length ?? 0}건</strong>
                </span>
                <span className="delta-chip">
                  기술 경고: {comparedQa.preflight?.warnings ?? 0}건 →{' '}
                  <strong>{selectedQa.preflight?.warnings ?? 0}건</strong>
                </span>
              </div>
            </div>
          )}

          <div className={`preview-canvas ${mode === 'compare' ? 'compare-mode' : ''}`}>
            {mode === 'compare' && attempts.length > 1 ? (
              <div className="compare-stage-grid">
                <div className="compare-pane">
                  <div className="compare-pane-head">
                    <span>기준: Run #{compared?.number}</span>
                    <small>{compared ? statuses[compared.status] : ''}</small>
                  </div>
                  <div className="compare-pane-body">
                    {compareBlob.url ? (
                      <div className="paper-wrap" style={{ width: `${zoom}%` }}>
                        <img
                          src={compareBlob.url}
                          alt={`비교 기준 시도 ${compared?.number} 미리보기`}
                          className="paper"
                        />
                      </div>
                    ) : (
                      <Empty title="비교 이미지를 불러오는 중입니다." />
                    )}
                  </div>
                </div>
                <div className="compare-pane current">
                  <div className="compare-pane-head">
                    <span>현재: Run #{selected?.number}</span>
                    <small>{selected ? statuses[selected.status] : ''}</small>
                  </div>
                  <div className="compare-pane-body">
                    {blob.url ? (
                      <div className="paper-wrap" style={{ width: `${zoom}%` }}>
                        <img
                          src={blob.url}
                          alt={`${identity.issue}호 ${identity.printed_page}면 시도 ${selected?.number}의 출력 PDF 미리보기`}
                          className="paper"
                        />
                      </div>
                    ) : (
                      <Empty title="현재 시도 이미지를 불러오는 중입니다." />
                    )}
                  </div>
                </div>
              </div>
            ) : blob.url ? (
              mode === 'pdf' ? (
                <iframe src={`${blob.url}#toolbar=1`} title="출력 PDF" className="pdf-frame" />
              ) : (
                <div className="paper-wrap" style={{ width: `${zoom}%` }}>
                  <img
                    src={blob.url}
                    alt={`${identity.issue}호 ${identity.printed_page}면 시도 ${selected?.number}의 출력 PDF 미리보기`}
                    className="paper"
                  />
                </div>
              )
            ) : blob.error ? (
              <Empty title="미리보기를 불러오지 못했습니다.">{blob.error}</Empty>
            ) : image || pdf ? (
              <div className="loading">
                <LoaderCircle className="spin" />
                PDF 미리보기 불러오는 중
              </div>
            ) : (
              <Empty
                title={
                  selected?.status === 'failed'
                    ? '이 시도는 PDF를 만들지 못했습니다.'
                    : '편집 결과가 이곳에 표시됩니다.'
                }
              >
                {selected?.status === 'failed'
                  ? '아래 실행 기록에서 원인을 확인하거나 이전 시도를 선택하세요.'
                  : '배치 계획을 제출하면 실제 IDML 편집과 PDF 렌더링을 시작합니다.'}
              </Empty>
            )}
          </div>

          <div className="preview-footer">
            <span>
              {mode === 'compare'
                ? `Run #${compared?.number || '-'} vs Run #${selected?.number || '-'} 나란히 비교`
                : '출력 PDF 기준 미리보기'}
            </span>
            <div className="toolbar-group">
              {pngs.length > 1 && (
                <select
                  aria-label="PDF 페이지"
                  value={page}
                  onChange={(e) => setPage(Number(e.target.value))}
                >
                  {pngs.map((f, i) => (
                    <option key={f.name} value={i}>
                      PDF {i + 1}페이지 / {pngs.length}
                    </option>
                  ))}
                </select>
              )}
              <button
                className="icon-button"
                aria-label="축소"
                disabled={zoom <= 40}
                onClick={() => setZoom((z) => z - 10)}
              >
                <Minus size={15} />
              </button>
              <span className="stat-mono">{zoom}%</span>
              <button
                className="icon-button"
                aria-label="확대"
                disabled={zoom >= 180}
                onClick={() => setZoom((z) => z + 10)}
              >
                <Plus size={15} />
              </button>
              <button
                className="icon-button"
                aria-label="미리보기 크기 맞추기"
                onClick={() => setZoom(85)}
              >
                <Maximize2 size={15} />
              </button>
            </div>
          </div>

          {selected && (
            <details className="attempt-records">
              <summary>
                시도 {selected.number} 실행 기록과 파일 {selected.files.length}개
              </summary>
              {selected.error && <p className="error-text">{selected.error}</p>}
              <DownloadFiles files={selected.files} run={run} />
              {selected.files
                .filter((f) =>
                  ['analysis.json', 'structure.json', 'execution.json'].includes(f.name),
                )
                .map((f) => (
                  <button
                    key={f.name}
                    className="text-button"
                    onClick={() => setJson({ title: f.name, path: f.download_url })}
                  >
                    {f.name} 살펴보기
                  </button>
                ))}
            </details>
          )}
        </section>

        {/* RIGHT PANEL: Co-pilot & Inspector */}
        <aside className="review-sidebar inspector-copilot">
          {!accepted && attempts.length > 0 && !active && (
            <Revision
              ref={revisionRef}
              job={job}
              selected={selected}
              run={run}
              busy={busy}
              injectedPrompt={injectedPrompt}
            />
          )}
          <div className="panel-title">
            <FileCheck2 size={18} />
            <h2>지면 검수</h2>
            {selected && <span>시도 {selected.number}</span>}
          </div>

          {/* Run Timeline (1..5 Checkpoint Chip Bar) */}
          {attempts.length > 0 && (
            <details className="attempt-history">
              <summary>시도 기록 ({attempts.length}/5)</summary>
              <div className="run-timeline-box">
                <div className="run-timeline-head">
                  <span>시도 타임라인 (Run 1~5)</span>
                  <small>{attempts.length}/5회</small>
                </div>
                <div className="run-timeline-chips" role="tablist" aria-label="시도 회차 타임라인">
                  {[1, 2, 3, 4, 5].map((slotNum) => {
                    const att = attempts.find((a) => a.number === slotNum);
                    if (!att) {
                      return (
                        <span key={slotNum} className="run-chip empty" aria-disabled="true">
                          #{slotNum}
                        </span>
                      );
                    }
                    const isCurrent = selected?.number === att.number;
                    const isAccepted = job.data.accepted_attempt === att.number;
                    const tone = isAccepted
                      ? 'accepted'
                      : att.status === 'succeeded'
                        ? 'succeeded'
                        : att.status === 'failed'
                          ? 'failed'
                          : 'running';
                    return (
                      <button
                        key={slotNum}
                        type="button"
                        role="tab"
                        aria-selected={isCurrent}
                        className={`run-chip ${tone} ${isCurrent ? 'current' : ''}`}
                        onClick={() => selectAttempt(att.number)}
                      >
                        <span className="run-chip-dot" />
                        Run #{att.number}
                        {isAccepted && <Check size={11} />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </details>
          )}

          {selected?.status === 'succeeded' ? (
            <Review
              key={`${job.id}-${selected.number}-${selected.review?.expected_version || 0}`}
              job={job}
              attempt={selected}
              run={run}
              busy={busy}
              active={active}
              onDirty={setReviewDirty}
              onQuickFix={!accepted ? handleClickToFix : undefined}
            />
          ) : (
            <div className="review-waiting">
              <FileCheck2 size={32} />
              <h3>출력 후 검수할 수 있어요</h3>
              <p>기술 검사와 실제 PDF 검토를 함께 확인합니다.</p>
            </div>
          )}
        </aside>
      </div>

      {json && <JsonViewer {...json} close={() => setJson(null)} />}
    </div>
  );
}

function PlanPanel({
  job,
  configured,
  run,
  busy,
  connectModel,
}: {
  job: Job;
  configured: boolean;
  run: Run;
  busy: boolean;
  connectModel: () => void;
}) {
  const api = useApi();
  const [plan, setPlan] = useState('');
  const [error, setError] = useState('');
  const [show, setShow] = useState(false);
  const previous = job.data.attempts.at(-1)?.plan;
  return (
    <section className="plan-panel">
      <div className="plan-intro">
        <span className="plan-icon">
          <Play size={20} />
        </span>
        <div>
          <h2>
            {configured ? '자동 편집을 시작할 준비가 됐습니다.' : '편집 모델을 연결해주세요.'}
          </h2>
          <p>
            {configured
              ? '연결된 모델이 원고와 이번 작업의 정책을 바탕으로 배치 계획을 작성합니다.'
              : 'OpenAI 또는 Anthropic API 키를 연결하면 이 지면의 자동 편집을 시작할 수 있습니다.'}
          </p>
        </div>
      </div>
      <div className="plan-actions">
        {!configured && (
          <button className="btn button primary" disabled={busy} onClick={connectModel}>
            API 키 연결하기
          </button>
        )}
        {configured && (
          <button
            className="btn button primary"
            disabled={busy}
            onClick={() => void run(() => api.requestPlan(job.id), '배치 계획을 요청했습니다.')}
          >
            <Play size={15} />
            자동 편집 시작
          </button>
        )}
        <button
          className="btn button"
          disabled={busy}
          onClick={() =>
            void run(() => api.download(`/api/edit-jobs/${job.id}/context`, 'editing-context.json'))
          }
        >
          <Download size={15} />
          편집 자료 받기
        </button>
        <button className="btn button" onClick={() => setShow((s) => !s)}>
          {show ? '계획 입력 접기' : '배치 계획 제출'}
        </button>
      </div>
      {show && (
        <form
          className="plan-editor"
          onSubmit={(e) => {
            e.preventDefault();
            setError('');
            let parsed: Record<string, unknown>;
            try {
              parsed = JSON.parse(plan);
              if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
            } catch {
              setError('배치 계획은 올바른 JSON 객체여야 합니다.');
              return;
            }
            void run(
              () =>
                api.send(`/api/edit-jobs/${job.id}/plan`, {
                  ...parsed,
                  expected_version: job.version,
                }),
              '배치 계획을 제출했습니다.',
            );
          }}
        >
          <div className="field-heading">
            <span>배치 계획 JSON</span>
            <div className="toolbar-group">
              {previous && (
                <button
                  className="text-button"
                  type="button"
                  onClick={() =>
                    setPlan(JSON.stringify({ ...previous, expected_version: job.version }, null, 2))
                  }
                >
                  이전 계획 가져오기
                </button>
              )}
              <label className="text-upload">
                <Upload size={14} />
                파일 불러오기
                <input
                  type="file"
                  accept=".json"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f && f.size <= 1_000_000) void f.text().then(setPlan);
                    else if (f) setError('계획 파일은 1 MB 이하로 선택해주세요.');
                  }}
                />
              </label>
            </div>
          </div>
          <textarea
            aria-label="배치 계획 JSON"
            className="code-input"
            rows={12}
            required
            value={plan}
            maxLength={1_000_000}
            onChange={(e) => setPlan(e.target.value)}
            spellCheck={false}
            placeholder="편집 자료에 포함된 Plan 스키마에 맞는 JSON을 입력하세요."
          />
          <p className="hint">
            원문은 기사 필드로 참조합니다. 임의 편집 명령·셸 명령·로컬 경로는 받지 않습니다.
          </p>
          <FormError message={error} />
          <button className="btn button primary" disabled={busy || !plan.trim()}>
            계획 제출하고 편집 실행
          </button>
        </form>
      )}
    </section>
  );
}

function Questions({ job, run, busy }: { job: Job; run: Run; busy: boolean }) {
  const api = useApi();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  return (
    <form
      className="questions-panel"
      onSubmit={(e) => {
        e.preventDefault();
        void run(
          () =>
            api.send(`/api/edit-jobs/${job.id}/answers`, {
              expected_version: job.version,
              answers,
            }),
          '답변을 저장했습니다. 배치 계획을 다시 요청할 수 있습니다.',
        );
      }}
    >
      <h2>편집 전에 확인이 필요합니다.</h2>
      {job.data.pending_questions?.map((q) => (
        <Field key={q.id} label={q.prompt}>
          <input
            required
            list={`answers-${q.id}`}
            maxLength={4096}
            value={answers[q.id] || ''}
            onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
          />
          <datalist id={`answers-${q.id}`}>
            {q.options?.map((o) => (
              <option key={o} value={o} />
            ))}
          </datalist>
        </Field>
      ))}
      <button className="btn button primary" disabled={busy}>
        답변 저장
      </button>
    </form>
  );
}

function Review({
  job,
  attempt,
  run,
  busy,
  active,
  onDirty,
  onQuickFix,
}: {
  job: Job;
  attempt: Attempt;
  run: Run;
  busy: boolean;
  active: boolean;
  onDirty: (dirty: boolean) => void;
  onQuickFix?: (instruction: string) => void;
}) {
  const api = useApi();
  const qa = (attempt.qa || {}) as QA;
  const saved = attempt.review;
  const accepted = job.data.status === 'accepted';
  const keys = [
    ...new Set([...(qa.required_review_keys || []), ...(qa.policy || []).map((p) => p.key)]),
  ];
  const [reviewOpen, setReviewOpen] = useState(!saved?.pdf_visually_reviewed);
  const [items, setItems] = useState<Record<string, Schema['ReviewItem']>>(() =>
    Object.fromEntries(
      keys.map((key) => [
        key,
        saved?.items.find((i) => i.key === key) || { key, verdict: 'unmeasured', evidence: '' },
      ]),
    ),
  );
  const [visual, setVisual] = useState(saved?.pdf_visually_reviewed || false);
  const [notes, setNotes] = useState(saved?.notes || '');
  const [ack, setAck] = useState(false);
  const [reason, setReason] = useState('');
  const changed =
    !accepted &&
    (saved
      ? visual !== saved.pdf_visually_reviewed ||
        notes !== (saved.notes || '') ||
        Object.values(items).some((item) => {
          const stored = saved.items.find((v) => v.key === item.key);
          return !stored || stored.evidence !== item.evidence || stored.verdict !== item.verdict;
        })
      : visual ||
        !!notes ||
        Object.values(items).some((item) => item.evidence || item.verdict !== 'unmeasured'));
  useEffect(() => {
    onDirty(changed);
    return () => onDirty(false);
  }, [changed, onDirty]);
  const issues =
    !!qa.overset_stories?.length ||
    !!qa.missing_font_families?.length ||
    !!qa.preflight?.issues?.length ||
    saved?.items.some((i) => i.verdict !== 'pass');
  return (
    <div className="review-content">
      <details
        className="review-details"
        open={reviewOpen || changed}
        onToggle={(event) => setReviewOpen(event.currentTarget.open)}
      >
        <summary>기술 검사 · PDF 검수 기록</summary>
        <div className="technical-title">
          기술 검사 (Preflight) <span>자동 측정</span>
        </div>
        <div className="technical-grid">
          <div>
            <span>글 넘침</span>
            <strong className={qa.overset_stories?.length ? 'warning-text' : 'success-text'}>
              {qa.overset_stories?.length ?? '—'}
              <small>건</small>
            </strong>
            {!!qa.overset_stories?.length && onQuickFix && (
              <button
                type="button"
                className="click-to-fix-btn"
                onClick={() =>
                  onQuickFix(
                    `글 넘침(${qa.overset_stories?.length}건)이 발생한 기사 프레임의 크기를 넓히거나 자간·줄간격을 조정해 넘침을 해소해주세요.`,
                  )
                }
              >
                <Wand2 size={11} /> Click-to-Fix
              </button>
            )}
          </div>
          <div>
            <span>원문 보존</span>
            <strong className={qa.source_text_preserved ? 'success-text' : 'warning-text'}>
              {qa.source_text_preserved ? '확인' : '미확인'}
            </strong>
          </div>
          <div>
            <span>폰트 누락</span>
            <strong className={qa.missing_font_families?.length ? 'warning-text' : 'success-text'}>
              {qa.missing_font_families?.length ?? '—'}
              <small>종</small>
            </strong>
          </div>
          <div>
            <span>기술 경고</span>
            <strong className={qa.preflight?.warnings ? 'warning-text' : ''}>
              {qa.preflight?.warnings ?? 0}
              <small>건</small>
            </strong>
          </div>
        </div>
        {!!qa.preflight?.issues?.length && (
          <details className="diagnostics">
            <summary>기술 진단 {qa.preflight.issues.length}건 보기</summary>
            {qa.preflight.issues.map((issue, i) => (
              <div key={i} className="diagnostic-row">
                <p>
                  <AlertCircle size={14} />
                  {issue.message}
                </p>
                {onQuickFix && (
                  <button
                    type="button"
                    className="click-to-fix-btn"
                    onClick={() => onQuickFix(`기술 진단 해결 요청: ${issue.message}`)}
                  >
                    <Wand2 size={11} /> 지시 추가
                  </button>
                )}
              </div>
            ))}
          </details>
        )}
        <div className="review-note">
          <AlertCircle size={16} />
          <span>넘침 0건만으로 편집 품질을 판단하지 않습니다. 출력 PDF를 직접 확인하세요.</span>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(
              () =>
                api.send(
                  `/api/edit-jobs/${job.id}/attempts/${attempt.number}/review`,
                  {
                    expected_version: job.version,
                    pdf_visually_reviewed: visual,
                    items: Object.values(items),
                    notes,
                  },
                  'PUT',
                ),
              '검수 기록을 저장했습니다.',
            );
          }}
        >
          <div className="technical-title">
            편집 품질 검토 <span>직접 기록</span>
          </div>
          <div className="review-items">
            {keys.map((key) => {
              const labelText =
                qa.policy?.find((p) => p.key === key)?.text || reviewLabels[key] || key;
              return (
                <details className="review-item" key={key}>
                  <summary>
                    <span>
                      {items[key].verdict === 'pass' ? (
                        <CheckCircle2 size={16} className="success-text" />
                      ) : items[key].verdict === 'issue' ? (
                        <XCircle size={16} className="warning-text" />
                      ) : (
                        <span className="unchecked-circle" />
                      )}
                      {labelText}
                    </span>
                    <small>
                      {items[key].verdict === 'pass'
                        ? '확인'
                        : items[key].verdict === 'issue'
                          ? '문제 있음'
                          : '미측정'}
                    </small>
                  </summary>
                  <div className="review-item-input">
                    <select
                      aria-label={`${labelText} 검수 판정`}
                      disabled={accepted}
                      value={items[key].verdict}
                      onChange={(e) =>
                        setItems((prev) => ({
                          ...prev,
                          [key]: {
                            ...prev[key],
                            verdict: e.target.value as Schema['ReviewItem']['verdict'],
                          },
                        }))
                      }
                    >
                      <option value="unmeasured">미측정 / 추가 검토</option>
                      <option value="pass">확인</option>
                      <option value="issue">문제 있음</option>
                    </select>
                    <textarea
                      aria-label={`${labelText} 검수 근거`}
                      disabled={accepted}
                      rows={2}
                      maxLength={8192}
                      placeholder="실제로 확인한 내용과 근거를 기록하세요."
                      value={items[key].evidence}
                      onChange={(e) =>
                        setItems((prev) => ({
                          ...prev,
                          [key]: { ...prev[key], evidence: e.target.value },
                        }))
                      }
                    />
                    {items[key].verdict === 'issue' && onQuickFix && (
                      <button
                        type="button"
                        className="click-to-fix-btn"
                        onClick={() =>
                          onQuickFix(
                            `[${labelText}] 위반 사항 수정: ${items[key].evidence || '해당 규칙을 준수하도록 재배치해주세요.'}`,
                          )
                        }
                      >
                        <Wand2 size={11} /> 이 문제를 AI 수정 지시로 보내기
                      </button>
                    )}
                  </div>
                </details>
              );
            })}
          </div>
          <Field label="검수 메모">
            <textarea
              rows={2}
              maxLength={4096}
              disabled={accepted}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </Field>
          <label className="check-line visual-confirm">
            <input
              type="checkbox"
              disabled={accepted}
              checked={visual}
              onChange={(e) => setVisual(e.target.checked)}
            />
            출력 PDF의 모든 페이지를 직접 확인했습니다.
          </label>
          {!accepted && (
            <button
              className="btn button full"
              disabled={busy || Object.values(items).some((i) => !i.evidence.trim())}
            >
              검수 기록 저장
            </button>
          )}
        </form>
      </details>
      {!accepted && (
        <div className="accept-panel">
          <h3>검토한 결과 채택</h3>
          <p>선택한 시도 {attempt.number}의 IDML·PDF·PNG를 최종본으로 저장합니다.</p>
          {issues && (
            <>
              <label className="check-line">
                <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
                남은 문제·미측정·기술 경고를 확인했습니다.
              </label>
              <textarea
                aria-label="남은 문제를 포함해 채택하는 이유"
                rows={2}
                value={reason}
                maxLength={4096}
                onChange={(e) => setReason(e.target.value)}
                placeholder="이 결과를 채택하는 이유"
              />
            </>
          )}
          <button
            className="btn button primary full"
            disabled={
              busy ||
              active ||
              changed ||
              !saved?.pdf_visually_reviewed ||
              (!!issues && (!ack || !reason.trim()))
            }
            onClick={() =>
              void run(
                () =>
                  api.send(`/api/edit-jobs/${job.id}/accept`, {
                    expected_version: job.version,
                    attempt: attempt.number,
                    acknowledge_remaining_issues: ack,
                    reason,
                  }),
                '검토한 결과를 최종본으로 채택했습니다.',
              )
            }
          >
            <Check size={16} />
            편집본 채택
          </button>
          {(changed || !saved?.pdf_visually_reviewed) && (
            <small>PDF 확인과 검수 기록 저장이 먼저 필요합니다.</small>
          )}
        </div>
      )}
      {accepted && (
        <div className="accepted-note">
          <CheckCircle2 size={20} />
          {job.data.accepted_attempt === attempt.number
            ? '검토를 거쳐 최종 채택된 결과입니다.'
            : '이전 편집 시도의 기록입니다. 채택한 결과는 시도 선택에서 확인하세요.'}
        </div>
      )}
    </div>
  );
}

function Revision({
  ref,
  job,
  selected,
  run,
  busy,
  injectedPrompt,
}: {
  ref?: React.Ref<HTMLFormElement>;
  job: Job;
  selected?: Attempt;
  run: Run;
  busy: boolean;
  injectedPrompt?: { text: string; seq: number } | null;
}) {
  const api = useApi();
  const [request, setRequest] = useState('');
  const [base, setBase] = useState(
    String(
      selected?.status === 'succeeded'
        ? selected.number
        : job.data.attempts.filter((a) => a.status === 'succeeded').at(-1)?.number || '',
    ),
  );

  useEffect(() => {
    if (selected?.status === 'succeeded') {
      setBase(String(selected.number));
    }
  }, [selected?.number, selected?.status]);

  useEffect(() => {
    if (injectedPrompt?.text) {
      setRequest((prev) =>
        prev.trim() ? `${prev.trim()}\n- ${injectedPrompt.text}` : injectedPrompt.text,
      );
    }
  }, [injectedPrompt?.seq, injectedPrompt?.text]);

  const quickPresets = [
    '넘침 텍스트 프레임 조정',
    '머리기사 제목·사진 강조',
    '단 간격 및 여백 균형 조정',
  ];

  return (
    <form
      ref={ref}
      className="revision-panel copilot-dock"
      onSubmit={(e) => {
        e.preventDefault();
        void run(
          () =>
            api.send(`/api/edit-jobs/${job.id}/revisions`, {
              expected_version: job.version,
              base_attempt: base ? Number(base) : null,
              request,
            }),
          '수정 요청을 저장했습니다. 새 배치 계획을 제출해주세요.',
        );
      }}
    >
      <div className="copilot-head">
        <Cpu size={17} />
        <h2>수정 지시</h2>
        <span>{job.data.attempts.length} / 5회 시도</span>
      </div>
      <details className="revision-options">
        <summary>수정 기준 · 빠른 지시</summary>
        <p>이전 편집 결과를 선택하거나 수정할 내용을 직접 입력합니다.</p>
        <div className="copilot-presets">
          {quickPresets.map((preset) => (
            <button
              key={preset}
              type="button"
              className="preset-chip"
              onClick={() =>
                setRequest((prev) => (prev.trim() ? `${prev.trim()}\n- ${preset}` : preset))
              }
            >
              + {preset}
            </button>
          ))}
        </div>
        <Field label="수정 기준">
          <select value={base} onChange={(e) => setBase(e.target.value)}>
            <option value="">최초 템플릿에서 다시 시작</option>
            {job.data.attempts
              .filter((a) => a.status === 'succeeded')
              .map((a) => (
                <option key={a.number} value={a.number}>
                  시도 {a.number}의 편집 결과
                </option>
              ))}
          </select>
        </Field>
      </details>
      <div className="revision-fields">
        <Field label="변경할 내용">
          <textarea
            required
            maxLength={16_000}
            rows={3}
            value={request}
            onChange={(e) => setRequest(e.target.value)}
            placeholder="예: 하단 기사 2줄 줄이고 사진 비율 4:3으로 유지"
          />
        </Field>
        <button
          className="btn button primary full"
          disabled={busy || job.data.attempts.length >= 5 || !request.trim()}
        >
          <RotateCcw size={14} /> 수정 요청 저장
        </button>
      </div>
      {job.data.attempts.length >= 5 && (
        <p className="warning-text">
          최대 5회 시도를 사용했습니다. 이전 검토 결과 중 채택할 시도를 선택해주세요.
        </p>
      )}
    </form>
  );
}
