import { useEffect, useState, type Ref } from 'react';
import { AlertCircle, Check, CheckCircle2, RefreshCw, Wand2, XCircle } from 'lucide-react';
import { isActive, reviewLabels } from '@/lib/api/client';
import { type Attempt, type Job, type Run, type Schema } from '@/types/editorial';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useApi } from '@/hooks/useApi';
import './JobReviewPanels.css';

type QA = {
  source_text_preserved?: boolean;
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

export function Review({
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
  const [reviewOpen, setReviewOpen] = useState(false);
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
    !!qa.preflight?.warnings ||
    !!qa.preflight?.errors ||
    saved?.items.some((i) => i.verdict !== 'pass');
  const quickFix = (instruction: string) => {
    if (changed && !confirm('저장하지 않은 검수 내용이 있습니다. 수정 지시로 이동할까요?')) return;
    setReviewOpen(false);
    onQuickFix?.(instruction);
  };
  return (
    <div className="screen08-signoff">
      {!accepted && (
        <button
          type="button"
          className="button primary full screen08-accept-button"
          disabled={busy || active || changed || attempt.status !== 'succeeded'}
          onClick={() => setReviewOpen(true)}
        >
          <Check size={18} />
          편집본 채택
        </button>
      )}
      <button type="button" className="screen08-review-link" onClick={() => setReviewOpen(true)}>
        {changed ? '저장하지 않은 검수 내용' : accepted ? '채택한 검수 기록 보기' : 'PDF 검수 기록'}
      </button>
      {reviewOpen && (
        <Modal
          title={accepted ? 'PDF 검수 기록' : '편집본 검수·채택'}
          description={`시도 ${attempt.number}의 출력 PDF와 검수 근거를 확인합니다.`}
          className="screen08-review-dialog"
          dirty={changed}
          close={() => setReviewOpen(false)}
        >
          <div className="screen08-review-dialog-content">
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
                      quickFix(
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
                <strong
                  className={qa.missing_font_families?.length ? 'warning-text' : 'success-text'}
                >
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
                        onClick={() => quickFix(`기술 진단 해결 요청: ${issue.message}`)}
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
                              quickFix(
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
            {!accepted && (
              <div className="accept-panel">
                <h3>검토한 결과 채택</h3>
                <p>선택한 시도 {attempt.number}의 IDML·PDF·PNG를 최종본으로 저장합니다.</p>
                {issues && (
                  <>
                    <label className="check-line">
                      <input
                        type="checkbox"
                        checked={ack}
                        onChange={(e) => setAck(e.target.checked)}
                      />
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
                    attempt.status !== 'succeeded' ||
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
          </div>
        </Modal>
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

export function Revision({
  ref,
  job,
  selected,
  run,
  busy,
  injectedPrompt,
  configured = false,
}: {
  ref?: Ref<HTMLFormElement>;
  job: Job;
  selected?: Attempt;
  run: Run;
  busy: boolean;
  injectedPrompt?: { text: string; seq: number } | null;
  configured?: boolean;
}) {
  const api = useApi();
  const [request, setRequest] = useState('');
  const atLimit = job.data.attempts.length >= 5;
  const disabled = busy || atLimit || isActive(job.data.status) || job.data.status === 'accepted';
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
      className="screen08-revision"
      onSubmit={(e) => {
        e.preventDefault();
        if (disabled || !request.trim()) return;
        void run(
          async () => {
            const revised = await api.send<Job>(`/api/edit-jobs/${job.id}/revisions`, {
              expected_version: job.version,
              base_attempt: base ? Number(base) : null,
              request,
            });
            if (
              configured &&
              revised.data.status === 'awaiting_plan' &&
              revised.data.attempts.length < 5
            ) {
              return api.requestPlan(revised.id);
            }
            return revised;
          },
          configured
            ? '수정 지시를 저장하고 편집을 요청했습니다.'
            : '수정 요청을 저장했습니다. 새 배치 계획을 제출해주세요.',
        );
      }}
    >
      <Field label="수정 지시">
        <textarea
          required
          disabled={disabled}
          maxLength={16_000}
          rows={6}
          value={request}
          onChange={(e) => setRequest(e.target.value)}
          placeholder="예: 하단 기사 2줄 줄이고 사진 비율 4:3으로 유지"
        />
      </Field>
      <button
        className="button primary full screen08-revise-button"
        disabled={disabled || !request.trim()}
      >
        <RefreshCw size={18} /> 수정하기
      </button>
      <details className="screen08-revision-options">
        <summary>수정 기준 · 빠른 지시</summary>
        <p>이전 편집 결과를 선택하거나 수정할 내용을 직접 입력합니다.</p>
        <div className="copilot-presets">
          {quickPresets.map((preset) => (
            <button
              key={preset}
              type="button"
              className="preset-chip"
              disabled={disabled}
              onClick={() =>
                setRequest((prev) => (prev.trim() ? `${prev.trim()}\n- ${preset}` : preset))
              }
            >
              + {preset}
            </button>
          ))}
        </div>
        <Field label="수정 기준">
          <select disabled={disabled} value={base} onChange={(e) => setBase(e.target.value)}>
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
      {atLimit && (
        <p className="warning-text">
          최대 5회 시도를 사용했습니다. 이전 검토 결과 중 채택할 시도를 선택해주세요.
        </p>
      )}
    </form>
  );
}
