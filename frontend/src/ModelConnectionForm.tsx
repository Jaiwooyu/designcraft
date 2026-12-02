import { useEffect, useState } from 'react';
import { CheckCircle2, LoaderCircle, Trash2 } from 'lucide-react';
import type { Schema } from './api/client';
import { Field, FormError, useApi } from './components';

type Connection = Schema['ModelConnectionState'];
type Provider = 'openai' | 'anthropic';

export function ModelConnectionForm({ changed }: { changed: () => Promise<void> }) {
  const api = useApi();
  const [connection, setConnection] = useState<Connection | null>(null);
  const [provider, setProvider] = useState<Provider>('openai');
  const [model, setModel] = useState('');
  const [key, setKey] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const selected = connection?.providers.find((p) => p.id === provider);

  useEffect(() => {
    const controller = new AbortController();
    setConnection(null);
    setError('');
    api
      .get<Connection>('/api/model-connection', controller.signal)
      .then((state) => {
        if (controller.signal.aborted) return;
        const active = state.provider || 'openai';
        setConnection(state);
        setProvider(active);
        setModel(state.providers.find((p) => p.id === active)!.model);
        setKey('');
      })
      .catch((e: Error) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [api, retry]);

  async function save(remove = false) {
    if (!connection || busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const state = remove
        ? await api.send<Connection>(
            `/api/model-connection/${provider}?expected_version=${connection.version}`,
            undefined,
            'DELETE',
          )
        : await api.send<Connection>(
            '/api/model-connection',
            {
              expected_version: connection.version,
              provider,
              model: model.trim(),
              api_key: key.trim() || null,
            },
            'PUT',
          );
      setConnection(state);
      setKey('');
      setMessage(
        remove
          ? '선택한 제공자의 키를 삭제했습니다.'
          : '연결을 확인하고 저장했습니다. 자동 편집을 시작할 수 있습니다.',
      );
      await changed();
    } catch (e) {
      setError(e instanceof Error ? e.message : '모델 연결을 저장하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="model-connection-form"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="model-connection-heading">
        <h3>편집 모델</h3>
        <span>
          {connection?.configured
            ? `${connection.providers.find((p) => p.id === connection.provider)?.name} 연결됨`
            : '미연결'}
        </span>
      </div>
      <p className="model-connection-copy">
        API 키를 한 번 연결하면 모든 프로젝트에서 자동 편집을 사용할 수 있습니다.
      </p>
      <FormError message={error || connection?.error || ''} />
      {!connection ? (
        error ? (
          <button type="button" className="text-button" onClick={() => setRetry((n) => n + 1)}>
            다시 불러오기
          </button>
        ) : (
          <p role="status" className="model-connection-copy">
            연결 설정을 불러오는 중…
          </p>
        )
      ) : (
        <>
          <Field label="제공자">
            <select
              value={provider}
              disabled={busy}
              onChange={(e) => {
                const value = e.target.value as Provider;
                setProvider(value);
                setModel(connection.providers.find((p) => p.id === value)!.model);
                setKey('');
                setMessage('');
                setError('');
              }}
            >
              {connection.providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.has_key ? ' · 키 저장됨' : ''}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="API 키"
            hint={
              selected?.has_key
                ? '저장된 키가 있습니다. 비워두면 기존 키로 연결합니다.'
                : '키는 서버에 저장되며 화면에 다시 표시되지 않습니다.'
            }
          >
            <input
              type="password"
              autoComplete="off"
              spellCheck={false}
              maxLength={4096}
              value={key}
              disabled={busy}
              required={!selected?.has_key}
              placeholder={
                selected?.has_key ? '새 키로 바꾸려면 입력하세요' : '제공자에게 발급받은 API 키'
              }
              onChange={(e) => setKey(e.target.value)}
            />
          </Field>
          <details className="model-options">
            <summary>모델 선택</summary>
            <Field label="모델 ID" hint={`기본 모델: ${selected?.default_model}`}>
              <input
                value={model}
                disabled={busy}
                required
                maxLength={128}
                pattern="[A-Za-z0-9._:\-]+"
                spellCheck={false}
                onChange={(e) => setModel(e.target.value)}
              />
            </Field>
          </details>
          <p className="model-connection-copy">
            자동 편집을 요청하면 기사 원문과 편집 지침이 선택한 제공자에게 전송됩니다.
          </p>
          {message && (
            <p className="model-connection-success" role="status">
              <CheckCircle2 size={16} />
              {message}
            </p>
          )}
          <div className="modal-actions">
            {selected?.has_key && (
              <button
                type="button"
                className="btn button"
                disabled={busy}
                onClick={() => void save(true)}
              >
                <Trash2 size={15} />키 삭제
              </button>
            )}
            <button
              className="btn button primary"
              disabled={busy || !model.trim() || (!key.trim() && !selected?.has_key)}
            >
              {busy && <LoaderCircle size={15} className="spin" />}
              {busy ? '처리 중…' : '저장하고 연결 확인'}
            </button>
          </div>
        </>
      )}
    </form>
  );
}
