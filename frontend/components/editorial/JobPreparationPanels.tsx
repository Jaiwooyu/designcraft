import { useId, useState } from 'react';
import { ChevronDown, Download, Play, Upload } from 'lucide-react';
import { type Job, type Run } from '@/types/editorial';
import { Field } from '@/components/ui/Field';
import { FormError } from '@/components/ui/FormError';
import { useApi } from '@/hooks/useApi';
import './JobPreparationPanels.css';

type PlanPanelProps = {
  job: Job;
  configured: boolean;
  run: Run;
  busy: boolean;
  connectModel: () => void;
};

export function PlanPanel({ job, configured, run, busy, connectModel }: PlanPanelProps) {
  const api = useApi();
  const [plan, setPlan] = useState('');
  const [error, setError] = useState('');
  const [show, setShow] = useState(false);
  const previous = job.data.attempts.at(-1)?.plan;

  return (
    <details className="job-preparation job-plan-options">
      <summary>
        편집 시작 · 배치 계획
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      <div className="job-preparation-body">
        <div className="job-plan-intro">
          <div>
            <h2>{configured ? '자동 편집을 시작합니다.' : '편집 모델을 연결해주세요.'}</h2>
            <p>
              {configured
                ? '연결된 모델로 이 지면의 배치 계획을 작성합니다.'
                : 'OpenAI 또는 Anthropic API 키를 연결하면 자동 편집을 시작할 수 있습니다.'}
            </p>
          </div>
          {configured ? (
            <button
              className="button primary"
              disabled={busy}
              onClick={() => void run(() => api.requestPlan(job.id), '배치 계획을 요청했습니다.')}
            >
              <Play size={15} />
              자동 편집 시작
            </button>
          ) : (
            <button className="button primary" disabled={busy} onClick={connectModel}>
              API 키 연결하기
            </button>
          )}
        </div>
        <div className="job-plan-secondary">
          <button
            className="button"
            disabled={busy}
            onClick={() =>
              void run(() =>
                api.download(`/api/edit-jobs/${job.id}/context`, 'editing-context.json'),
              )
            }
          >
            <Download size={15} />
            편집 자료 받기
          </button>
          <button
            className="button"
            aria-expanded={show}
            onClick={() => setShow((value) => !value)}
          >
            {show ? '계획 입력 접기' : '배치 계획 제출'}
          </button>
        </div>
        {show && (
          <form
            className="job-plan-editor"
            onSubmit={(event) => {
              event.preventDefault();
              setError('');
              let parsed: Record<string, unknown>;
              try {
                parsed = JSON.parse(plan);
                if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
                  throw new Error();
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
            <div className="job-plan-editor-heading">
              <strong>배치 계획 JSON</strong>
              <div className="job-plan-secondary">
                {previous && (
                  <button
                    className="text-button"
                    type="button"
                    onClick={() =>
                      setPlan(
                        JSON.stringify({ ...previous, expected_version: job.version }, null, 2),
                      )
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
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file && file.size <= 1_000_000) {
                        void file
                          .text()
                          .then(setPlan)
                          .catch(() => setError('계획 파일을 읽지 못했습니다.'));
                      } else if (file) setError('계획 파일은 1 MB 이하로 선택해주세요.');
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
              onChange={(event) => setPlan(event.target.value)}
              spellCheck={false}
              placeholder="편집 자료에 포함된 Plan 스키마에 맞는 JSON을 입력하세요."
            />
            <p className="hint">
              원문은 기사 필드로 참조합니다. 임의 편집 명령·셸 명령·로컬 경로는 받지 않습니다.
            </p>
            <FormError message={error} />
            <button className="button primary" disabled={busy || !plan.trim()}>
              계획 제출하고 편집 실행
            </button>
          </form>
        )}
      </div>
    </details>
  );
}

export function Questions({ job, run, busy }: { job: Job; run: Run; busy: boolean }) {
  const api = useApi();
  const prefix = useId();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  return (
    <form
      className="job-preparation job-questions"
      onSubmit={(event) => {
        event.preventDefault();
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
      {job.data.pending_questions?.map((question) => (
        <Field key={question.id} label={question.prompt}>
          <input
            required
            list={`${prefix}-${question.id}`}
            maxLength={4096}
            value={answers[question.id] || ''}
            onChange={(event) =>
              setAnswers((previous) => ({ ...previous, [question.id]: event.target.value }))
            }
          />
          <datalist id={`${prefix}-${question.id}`}>
            {question.options?.map((option) => (
              <option key={option} value={option} />
            ))}
          </datalist>
        </Field>
      ))}
      <button className="button primary" disabled={busy}>
        답변 저장
      </button>
    </form>
  );
}
