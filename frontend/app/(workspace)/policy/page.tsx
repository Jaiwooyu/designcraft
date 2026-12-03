import { useEffect, useState } from 'react';
import { Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { type Policy, type Run } from '@/types/editorial';
import { Field } from '@/components/ui/Field';
import { FormError } from '@/components/ui/FormError';
import { useApi } from '@/hooks/useApi';
import './page.css';

export default function PolicyPage({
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
          </div>
          <textarea
            className="policy-text"
            aria-label="사용자 전역 규칙"
            rows={8}
            maxLength={262_144}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="이 신문에 적용할 편집 규칙을 입력하세요."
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
              <Field label="승인한 예외">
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
            {dirty && <span>저장하지 않은 변경사항</span>}
            <button className="btn button primary" disabled={busy || !dirty}>
              프로젝트 정책으로 저장
            </button>
          </div>
        </section>
      </form>
    </>
  );
}
