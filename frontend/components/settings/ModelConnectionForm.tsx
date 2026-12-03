import { useEffect, useState } from 'react';
import { CheckCircle2, LoaderCircle, Trash2 } from 'lucide-react';
import { type Schema } from '@/types/editorial';
import { Field } from '@/components/ui/Field';
import { FormError } from '@/components/ui/FormError';
import { useApi } from '@/hooks/useApi';

type Connection = Schema['ModelConnectionState'];

type Provider = 'openai' | 'anthropic';

type ModelOption = Schema['ModelOption'];

type Effort = NonNullable<Schema['ModelConnectionInput']['reasoning_effort']>;

const effortNames: Record<Effort, string> = {
  auto: '모델 기본값',
  none: '사용 안 함',
  minimal: '최소',
  low: '낮음',
  medium: '보통',
  high: '높음',
  xhigh: '매우 높음',
  max: '최대',
};

function modelName(id: string) {
  if (id.startsWith('gpt-')) return `GPT-${id.slice(4).replaceAll('-', ' ')}`;
  return id.replace(/^claude-/, 'Claude ').replaceAll('-', ' ');
}

export function ModelConnectionForm({ changed }: { changed: () => Promise<void> }) {
  const api = useApi();
  const [connection, setConnection] = useState<Connection | null>(null);
  const [provider, setProvider] = useState<Provider>('openai');
  const [model, setModel] = useState('');
  const [effort, setEffort] = useState<Effort>('auto');
  const [models, setModels] = useState<ModelOption[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelError, setModelError] = useState('');
  const [catalogRetry, setCatalogRetry] = useState(0);
  const [key, setKey] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const selected = connection?.providers.find((p) => p.id === provider);
  const selectedModel = models.find((m) => m.id === model);
  const effortOptions: Effort[] = selectedModel?.reasoning_options ||
    selected?.reasoning_options || ['auto'];
  const modelAvailable =
    !!selectedModel || (!key.trim() && selected?.has_key && model === selected.model);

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
        setEffort(state.providers.find((p) => p.id === active)!.reasoning_effort || 'auto');
        setKey('');
      })
      .catch((e: Error) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [api, retry]);

  useEffect(() => {
    const controller = new AbortController();
    const saved = connection?.providers.find((p) => p.id === provider);
    setModels([]);
    setModelError('');
    if (!connection || (!key.trim() && !saved?.has_key)) {
      setLoadingModels(false);
      return;
    }
    setLoadingModels(true);
    const timer = setTimeout(
      () => {
        void api
          .response('/api/model-connection/models', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              expected_version: connection.version,
              provider,
              api_key: key.trim() || null,
            }),
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(60_000)]),
          })
          .then((response) => response.json() as Promise<Schema['ModelCatalog']>)
          .then((catalog) => {
            if (controller.signal.aborted) return;
            setModels(catalog.models);
            setModel((current) => {
              const chosen =
                catalog.models.find((m) => m.id === current) ||
                catalog.models.find((m) => m.id === saved?.model) ||
                catalog.models.find((m) => m.id === saved?.default_model) ||
                catalog.models[0];
              return chosen?.id || '';
            });
          })
          .catch((e: Error) => {
            if (!controller.signal.aborted) setModelError(e.message);
          })
          .finally(() => {
            if (!controller.signal.aborted) setLoadingModels(false);
          });
      },
      key.trim() ? 600 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [api, connection, provider, key, catalogRetry]);

  useEffect(() => {
    const chosen = models.find((item) => item.id === model);
    if (chosen)
      setEffort((current) => (chosen.reasoning_options.includes(current) ? current : 'auto'));
  }, [models, model]);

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
              reasoning_effort: effort,
              api_key: key.trim() || null,
            },
            'PUT',
          );
      setConnection(state);
      setKey('');
      setModel(state.providers.find((p) => p.id === provider)!.model);
      setEffort(state.providers.find((p) => p.id === provider)!.reasoning_effort || 'auto');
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
                setEffort(
                  connection.providers.find((p) => p.id === value)!.reasoning_effort || 'auto',
                );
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
              onChange={(e) => {
                setKey(e.target.value);
                setMessage('');
              }}
            />
          </Field>
          <Field
            label="모델"
            hint={
              loadingModels
                ? '사용 가능한 모델을 불러오는 중…'
                : '이 API 키로 사용할 수 있는 편집 모델입니다.'
            }
          >
            <select
              value={modelAvailable ? model : ''}
              disabled={busy || loadingModels || !models.length}
              required
              onChange={(e) => {
                const next = models.find((m) => m.id === e.target.value)!;
                setModel(next.id);
                setEffort((current) =>
                  next.reasoning_options.includes(current) ? current : 'auto',
                );
                setMessage('');
              }}
            >
              {!modelAvailable && (
                <option value="">
                  {loadingModels
                    ? '모델 불러오는 중…'
                    : 'API 키를 입력하면 모델을 선택할 수 있습니다'}
                </option>
              )}
              {modelAvailable && !selectedModel && (
                <option value={model}>{modelName(model)} · 저장됨</option>
              )}
              {models.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
          <div className="model-catalog-actions">
            <button
              type="button"
              className="text-button"
              disabled={busy || loadingModels || (!key.trim() && !selected?.has_key)}
              onClick={() => setCatalogRetry((n) => n + 1)}
            >
              {loadingModels && <LoaderCircle size={14} className="spin" />}
              모델 목록 새로고침
            </button>
          </div>
          <FormError message={modelError} />
          <Field
            label="추론 강도"
            hint={
              !modelAvailable
                ? '모델을 선택하면 사용할 수 있는 추론 강도가 표시됩니다.'
                : effortOptions.length <= 1
                  ? '이 모델은 추론 강도 조절을 지원하지 않아 기본값을 사용합니다.'
                  : '기사 배치와 PDF 수정에 함께 적용합니다. 강도가 높을수록 시간과 비용이 늘어날 수 있습니다.'
            }
          >
            <select
              value={effort}
              disabled={busy || loadingModels || !modelAvailable || effortOptions.length <= 1}
              onChange={(e) => {
                setEffort(e.target.value as Effort);
                setMessage('');
              }}
            >
              {effortOptions.map((level) => (
                <option key={level} value={level}>
                  {effortNames[level]}
                </option>
              ))}
            </select>
          </Field>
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
              disabled={
                busy || loadingModels || !modelAvailable || (!key.trim() && !selected?.has_key)
              }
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
