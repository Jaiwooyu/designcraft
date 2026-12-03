import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ChevronLeft, Download, LoaderCircle, Maximize2, Minus, Plus, Square } from 'lucide-react';
import { type Capabilities, type Job, type Run } from '@/types/editorial';
import { DownloadFiles } from '@/components/ui/DownloadFiles';
import { Empty } from '@/components/ui/Empty';
import { JsonViewer } from '@/components/ui/JsonViewer';
import { useApi } from '@/hooks/useApi';
import { useBlob } from '@/hooks/useBlob';
import { PlanPanel, Questions } from '@/components/editorial/JobPreparationPanels';
import { Review, Revision } from '@/components/editorial/JobReviewPanels';
import { JobStatusBadge } from '@/components/editorial/JobStatusBadge';
import { WebArticlePreview } from '@/components/editorial/WebArticlePreview';
import { jobIdentity } from '@/lib/editorial/jobs';
import '@/components/editorial/JobStudio.css';

export default function JobPage({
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
  const [injectedPrompt, setInjectedPrompt] = useState<{ text: string; seq: number } | null>(null);
  const revisionRef = useRef<HTMLFormElement | null>(null);
  const identity = jobIdentity(job);
  const attempts = job.data.attempts;
  const active = ['queued', 'running', 'cancelling'].includes(job.data.status);
  const accepted = job.data.status === 'accepted';
  const final = job.data.final as { download_url: string } | undefined;
  const fallback =
    job.data.accepted_attempt ||
    attempts.filter((attempt) => attempt.status === 'succeeded').at(-1)?.number ||
    attempts.at(-1)?.number ||
    0;
  const selected = attempts.find((attempt) => attempt.number === (number || fallback));
  const otherAttempts = attempts.filter((attempt) => attempt.number !== selected?.number);
  const defaultCompare =
    otherAttempts.filter((attempt) => attempt.status === 'succeeded').at(-1)?.number ||
    otherAttempts.at(-1)?.number ||
    0;
  const compared = otherAttempts.find(
    (attempt) => attempt.number === (compareNumber || defaultCompare),
  );
  const pngs = (selected?.files || [])
    .filter((file) => /^pdf-page-.*\.png$/.test(file.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const image = pngs[page] || pngs[0] || selected?.files.find((file) => file.name === 'layout.png');
  const pdf = selected?.files.find((file) => file.name === 'layout.pdf');
  const blob = useBlob(mode === 'pdf' ? pdf?.download_url : image?.download_url);
  const comparePngs = (compared?.files || [])
    .filter((file) => /^pdf-page-.*\.png$/.test(file.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const compareImage =
    comparePngs[page] ||
    comparePngs[0] ||
    compared?.files.find((file) => file.name === 'layout.png');
  const compareBlob = useBlob(mode === 'compare' ? compareImage?.download_url : undefined);
  const hasPreview = !!image || !!pdf;
  const showEditor = !accepted && !active && !!selected && hasPreview;
  const paperStyle = { '--preview-scale': zoom / 85 } as CSSProperties;
  const filename = identity.issue + '호_' + identity.printed_page + '면';

  useEffect(() => {
    onDirty(reviewDirty);
    return () => onDirty(false);
  }, [reviewDirty, onDirty]);

  useEffect(() => {
    setPage(0);
  }, [selected?.number, job.id]);

  const selectAttempt = (target: number) => {
    if (target === selected?.number) return;
    if (!reviewDirty || confirm('저장하지 않은 검수 내용이 있습니다. 다른 시도를 볼까요?')) {
      setNumber(target);
      setCompareNumber(0);
    }
  };

  const handleQuickFix = (text: string) => {
    setInjectedPrompt((previous) => ({ text, seq: (previous?.seq || 0) + 1 }));
    setTimeout(() => {
      revisionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      revisionRef.current?.querySelector('textarea')?.focus();
    }, 60);
  };

  const finalAttempt = attempts.find((attempt) => attempt.number === job.data.accepted_attempt);

  return (
    <div
      className="job-view studio-workbench screen08"
      data-status={job.data.status}
      data-has-preview={hasPreview}
      data-has-editor={showEditor}
    >
      <div className="studio-header">
        <button className="back-link studio-back" onClick={back}>
          <ChevronLeft size={18} />
          편집실
        </button>
        <div className="page-heading compact">
          <h1>
            {identity.issue}호 <span className="muted">/</span> {identity.printed_page}면{' '}
            <small>{identity.section}</small>
          </h1>
          <div className="heading-actions">
            <JobStatusBadge status={job.data.status} />
            {!accepted &&
              ['awaiting_plan', 'awaiting_input', 'queued', 'running'].includes(
                job.data.status,
              ) && (
                <button
                  className="button"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      () => api.send('/api/resources/' + job.id + '/cancel'),
                      '취소를 요청했습니다.',
                    )
                  }
                >
                  <Square size={14} />
                  작업 취소
                </button>
              )}
            {accepted && <WebArticlePreview job={job} disabled={busy} />}
          </div>
        </div>
      </div>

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

      <div className="review-layout workbench-3col binder-collapsed">
        <section className="preview-panel canvas-stage" aria-label="지면 미리보기">
          <div className="preview-toolbar">
            <select
              aria-label="검토할 시도"
              value={selected?.number || ''}
              disabled={!attempts.length}
              onChange={(event) => selectAttempt(Number(event.target.value))}
            >
              {!attempts.length && <option value="">시도 선택</option>}
              {attempts.map((attempt) => (
                <option key={attempt.number} value={attempt.number}>
                  {'시도 ' +
                    attempt.number +
                    (attempt.number === job.data.accepted_attempt ? ' / 채택' : '')}
                </option>
              ))}
            </select>
            <div className="preview-modes" role="group" aria-label="미리보기 방식">
              <button
                className={'toolbar-button ' + (mode === 'image' ? 'active' : '')}
                aria-pressed={mode === 'image'}
                onClick={() => setMode('image')}
              >
                이미지
              </button>
              <button
                className={'toolbar-button ' + (mode === 'compare' ? 'active' : '')}
                aria-pressed={mode === 'compare'}
                disabled={attempts.length < 2}
                onClick={() => setMode('compare')}
              >
                나란히 비교
              </button>
              <button
                className={'toolbar-button ' + (mode === 'pdf' ? 'active' : '')}
                aria-pressed={mode === 'pdf'}
                disabled={!pdf}
                onClick={() => setMode('pdf')}
              >
                PDF
              </button>
            </div>
          </div>

          {mode === 'compare' && otherAttempts.length > 0 && (
            <label className="compare-selector">
              비교할 시도
              <select
                value={compared?.number || ''}
                onChange={(event) => setCompareNumber(Number(event.target.value))}
              >
                {otherAttempts.map((attempt) => (
                  <option key={attempt.number} value={attempt.number}>
                    {'시도 ' + attempt.number}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className={'preview-canvas ' + (mode === 'compare' ? 'compare-mode' : '')}>
            {mode === 'compare' && otherAttempts.length > 0 ? (
              <div className="compare-stage-grid">
                <div className="compare-pane">
                  <div className="compare-pane-head">{'시도 ' + compared?.number}</div>
                  <div className="compare-pane-body">
                    {compareBlob.url ? (
                      <div className="paper-wrap" style={paperStyle}>
                        <img
                          src={compareBlob.url}
                          alt={'비교 기준 시도 ' + compared?.number + ' 지면'}
                          className="paper"
                        />
                      </div>
                    ) : (
                      <Empty
                        title={
                          compareBlob.error
                            ? '미리보기를 불러오지 못했습니다.'
                            : '미리보기를 불러오는 중입니다.'
                        }
                      />
                    )}
                  </div>
                </div>
                <div className="compare-pane current">
                  <div className="compare-pane-head">{'시도 ' + selected?.number}</div>
                  <div className="compare-pane-body">
                    {blob.url ? (
                      <div className="paper-wrap" style={paperStyle}>
                        <img
                          src={blob.url}
                          alt={'현재 시도 ' + selected?.number + ' 지면'}
                          className="paper"
                        />
                      </div>
                    ) : (
                      <Empty
                        title={
                          blob.error
                            ? '미리보기를 불러오지 못했습니다.'
                            : '미리보기를 불러오는 중입니다.'
                        }
                      />
                    )}
                  </div>
                </div>
              </div>
            ) : blob.url ? (
              mode === 'pdf' ? (
                <iframe src={blob.url + '#toolbar=1'} title="출력 PDF" className="pdf-frame" />
              ) : (
                <div className="paper-wrap" style={paperStyle}>
                  <img
                    src={blob.url}
                    alt={filename + ' 시도 ' + selected?.number + ' 지면'}
                    className="paper"
                  />
                </div>
              )
            ) : blob.error ? (
              <Empty title="미리보기를 불러오지 못했습니다." />
            ) : hasPreview ? (
              <div className="loading">
                <LoaderCircle className="spin" />
              </div>
            ) : (
              <Empty title="출력 결과를 기다리고 있습니다." />
            )}
          </div>

          {hasPreview && (
            <>
              <div className="preview-footer">
                {pngs.length > 1 ? (
                  <select
                    aria-label="PDF 페이지"
                    value={page}
                    onChange={(event) => setPage(Number(event.target.value))}
                  >
                    {pngs.map((file, index) => (
                      <option key={file.name} value={index}>
                        {index + 1 + ' / ' + pngs.length + ' 페이지'}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span>1 / 1 페이지</span>
                )}
                <div className="toolbar-group">
                  <button
                    className="icon-button"
                    aria-label="축소"
                    disabled={zoom <= 40 || mode === 'pdf'}
                    onClick={() => setZoom((value) => Math.max(40, value - 10))}
                  >
                    <Minus size={18} />
                  </button>
                  <span>{zoom}%</span>
                  <button
                    className="icon-button"
                    aria-label="확대"
                    disabled={zoom >= 180 || mode === 'pdf'}
                    onClick={() => setZoom((value) => Math.min(180, value + 10))}
                  >
                    <Plus size={18} />
                  </button>
                  <button
                    className="icon-button"
                    aria-label="미리보기 크기 맞추기"
                    disabled={mode === 'pdf'}
                    onClick={() => setZoom(85)}
                  >
                    <Maximize2 size={18} />
                  </button>
                </div>
              </div>
              {pdf && (
                <button
                  className="button preview-download"
                  onClick={() => void run(() => api.download(pdf.download_url, filename + '.pdf'))}
                >
                  <Download size={18} />
                  출력 PDF 다운로드
                </button>
              )}
            </>
          )}
        </section>

        {showEditor && selected && (
          <aside
            className="review-sidebar inspector-copilot screen08-review-card"
            aria-label="수정과 채택"
          >
            <Revision
              ref={revisionRef}
              job={job}
              selected={selected}
              run={run}
              busy={busy}
              configured={!!caps?.model.configured}
              injectedPrompt={injectedPrompt}
            />
            {selected.status === 'succeeded' && (
              <Review
                key={job.id + '-' + selected.number}
                job={job}
                attempt={selected}
                run={run}
                busy={busy}
                active={active}
                onDirty={setReviewDirty}
                onQuickFix={handleQuickFix}
              />
            )}
          </aside>
        )}
      </div>

      {accepted && finalAttempt && (
        <section className="screen08-final-files">
          <h2>최종 채택본</h2>
          <DownloadFiles files={finalAttempt.files} run={run} />
          {final && (
            <button
              className="button primary"
              disabled={busy}
              onClick={() => void run(() => api.download(final.download_url, filename + '.zip'))}
            >
              <Download size={18} />
              최종본 다운로드
            </button>
          )}
          <Review
            key={job.id + '-accepted-' + finalAttempt.number}
            job={job}
            attempt={finalAttempt}
            run={run}
            busy={busy}
            active={false}
            onDirty={setReviewDirty}
          />
        </section>
      )}

      {selected && (
        <details className="attempt-records">
          <summary>{'시도 ' + selected.number + ' 실행 기록과 파일'}</summary>
          {selected.error && <p className="error-text">{selected.error}</p>}
          <DownloadFiles files={selected.files} run={run} />
          {selected.files
            .filter((file) =>
              ['analysis.json', 'structure.json', 'execution.json'].includes(file.name),
            )
            .map((file) => (
              <button
                key={file.name}
                className="text-button"
                onClick={() => setJson({ title: file.name, path: file.download_url })}
              >
                {file.name + ' 살펴보기'}
              </button>
            ))}
        </details>
      )}
      {!hasPreview && selected && !accepted && !active && job.data.status !== 'awaiting_plan' && (
        <div className="screen08-retry">
          <Revision
            job={job}
            selected={selected}
            run={run}
            busy={busy}
            configured={!!caps?.model.configured}
          />
        </div>
      )}
      {json && <JsonViewer {...json} close={() => setJson(null)} />}
    </div>
  );
}
