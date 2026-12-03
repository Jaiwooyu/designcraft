import { useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/api/client';
import { type Asset, type NasImportResult, type Run } from '@/types/editorial';
import { Field } from '@/components/ui/Field';
import { FormError } from '@/components/ui/FormError';
import { useApi } from '@/hooks/useApi';
import './NasPhotoImport.css';

type PhotoPage = { names: string[]; folders: string[]; next_offset: number | null };

type SelectedPhoto = { subfolder: string; name: string };

type NasSession = { project_id: string | null };

export function NasPhotoImport({
  project,
  busy,
  run,
  attach,
  openWorkspace,
  leaveWorkspace,
  canLeaveWorkspace,
  automatic = false,
}: {
  project: string;
  busy: boolean;
  run: Run;
  attach?: (asset: Asset) => void;
  openWorkspace?: (projectId: string) => void;
  leaveWorkspace: () => void;
  canLeaveWorkspace: () => boolean;
  automatic?: boolean;
}) {
  const api = useApi();
  const nas = '/api/projects/' + project + '/imports/nas';
  const endpoint = nas + '/photos';
  const session = '/api/nas/session';
  const account = useRef<HTMLInputElement>(null);
  const password = useRef<HTMLInputElement>(null);
  const [workspace, setWorkspace] = useState<string | null>(null);
  const connected = workspace !== null && workspace === project;
  const [checking, setChecking] = useState(true);
  const [folder, setFolder] = useState('');
  const [listing, setListing] = useState<{ subfolder: string; page: PhotoPage }>();
  const [selected, setSelected] = useState<SelectedPhoto[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [result, setResult] = useState<{ project: string; value: NasImportResult }>();

  useEffect(() => {
    const controller = new AbortController();
    api
      .get<NasSession>(session, controller.signal)
      .then((state) => setWorkspace(state.project_id))
      .catch(() => {
        if (!controller.signal.aborted) setError('NAS 연결 상태를 확인하지 못했습니다.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setChecking(false);
      });
    return () => controller.abort();
  }, [api, project, session]);

  function resetConnection() {
    setWorkspace(null);
    setResult(undefined);
    setListing(undefined);
    setSelected([]);
  }

  async function connect() {
    const id = account.current?.value.trim();
    const input = password.current;
    if (!id || !input?.value) {
      setError('NAS 아이디와 비밀번호를 입력해주세요.');
      return;
    }
    setLoading(true);
    setError('');
    const pending = api.send<NasSession>(session, { account: id, password: input.value });
    input.value = '';
    try {
      const { project_id } = await pending;
      setWorkspace(project_id);
      if (project_id && project_id !== project) openWorkspace?.(project_id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'NAS에 연결하지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }

  async function disconnect() {
    if (!canLeaveWorkspace()) return;
    setLoading(true);
    setError('');
    try {
      await api.send(session, undefined, 'DELETE');
      resetConnection();
      if (connected) leaveWorkspace();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'NAS 연결을 종료하지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }

  async function listPhotos(subfolder = '', offset = 0) {
    const name = folder.trim();
    if (!name) return;
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ folder: name, subfolder, offset: String(offset) });
      const page = await api.get<PhotoPage>(endpoint + '?' + params);
      setListing((previous) => ({
        subfolder,
        page: {
          names: [...new Set([...(offset ? previous?.page.names || [] : []), ...page.names])],
          folders: [
            ...new Set([...(offset ? previous?.page.folders || [] : []), ...(page.folders ?? [])]),
          ],
          next_offset: page.next_offset,
        },
      }));
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 403) resetConnection();
      setError(cause instanceof Error ? cause.message : 'NAS 폴더를 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }

  async function importSelected() {
    if (!listing) return;
    setError('');
    const failures: string[] = [];
    await run(async () => {
      for (const photo of selected) {
        const params = new URLSearchParams({ folder: folder.trim(), ...photo });
        try {
          const asset = await api.send<Asset>(endpoint + '?' + params);
          attach?.(asset);
          setSelected((current) => current.filter((item) => item !== photo));
        } catch (cause) {
          if (cause instanceof ApiError && cause.status === 403) {
            resetConnection();
            setError(cause.message);
            return;
          }
          const message = cause instanceof Error ? cause.message : '사진을 가져오지 못했습니다.';
          const path = photo.subfolder ? photo.subfolder + '/' + photo.name : photo.name;
          failures.push(path + ' / ' + message);
        }
      }
      if (failures.length) setError(failures.join('\n'));
    });
  }

  async function importRecentIssues() {
    setError('');
    setResult(undefined);
    setSyncing(true);
    try {
      await run(async () => {
        try {
          const value = await api.importNasArticles(project);
          setResult({ project, value });
        } catch (cause) {
          if (cause instanceof ApiError && cause.status === 403) resetConnection();
          setError(cause instanceof Error ? cause.message : 'NAS 자동 연동에 실패했습니다.');
        }
      });
    } finally {
      setSyncing(false);
    }
  }

  const parts = listing?.subfolder ? listing.subfolder.split('/') : [];
  const disabled = busy || loading || checking;

  if (automatic) {
    const issues = result?.project === project ? result.value.issues : undefined;
    return (
      <section className="nas-settings" aria-labelledby="nas-settings-title">
        <div className="nas-settings-heading">
          <h2 id="nas-settings-title">NAS 자동 연동</h2>
          <span className={connected ? 'nas-settings-connected' : ''} role="status">
            {checking ? '확인 중…' : connected ? '연결됨' : '미연결'}
          </span>
        </div>
        {!checking &&
          !connected &&
          (workspace ? (
            <button
              type="button"
              className="button primary"
              disabled={disabled}
              onClick={() => openWorkspace?.(workspace)}
            >
              내 NAS 작업공간 열기
            </button>
          ) : (
            <fieldset className="nas-settings-credentials" disabled={disabled}>
              <Field label="NAS 아이디">
                <input ref={account} maxLength={255} autoComplete="off" />
              </Field>
              <Field label="NAS 비밀번호">
                <input
                  ref={password}
                  type="password"
                  maxLength={1024}
                  autoComplete="off"
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      if (!disabled) void connect();
                    }
                  }}
                />
              </Field>
              <button type="button" className="button primary" onClick={() => void connect()}>
                {loading ? '연결 중…' : 'NAS 연결'}
              </button>
            </fieldset>
          ))}
        {connected && (
          <div className="nas-settings-actions">
            <button
              type="button"
              className="button primary"
              disabled={disabled || syncing}
              onClick={() => void importRecentIssues()}
            >
              {syncing ? 'NAS에서 최근 호수를 가져오는 중…' : 'NAS 자동 연동'}
            </button>
            <button
              type="button"
              className="button"
              disabled={disabled || syncing}
              onClick={() => void disconnect()}
            >
              NAS 연결 끊기
            </button>
          </div>
        )}
        {issues && (
          <div role="status">
            {issues.length === 0 ? (
              <p>기사집배신에서 호수 폴더를 찾지 못했습니다.</p>
            ) : (
              <ul>
                {issues.map((issue) => (
                  <li key={issue.issue}>
                    <strong>{issue.issue}호</strong>{' '}
                    {`새 원고 ${issue.articles}건 / 이번에 추가한 사진 ${issue.photos}장 / 기존 원고 ${issue.skipped_articles}건 / 미연결 사진 ${issue.unmatched_photos}장`}
                    {!!issue.skipped_files && ` / 처리 보류 파일 ${issue.skipped_files}개`}
                    {issue.error && <p>{issue.error}</p>}
                    {issue.warnings.length > 0 && (
                      <details>
                        <summary>확인할 내용</summary>
                        <ul>
                          {issue.warnings.map((warning, index) => (
                            <li key={index}>{warning}</li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <FormError message={error} />
      </section>
    );
  }

  if (!checking && !workspace) {
    return (
      <div className="nas-connection-notice">
        {error ? (
          <FormError message={error} />
        ) : (
          <p>NAS가 연결되지 않았습니다. 프로필에서 연결해 주세요.</p>
        )}
      </div>
    );
  }

  return (
    <details className="info-box">
      <summary>{automatic ? 'NAS 자동 연동' : '옥천신문 NAS에서 사진 가져오기'}</summary>
      {checking ? null : workspace && !connected ? (
        openWorkspace ? (
          <button
            type="button"
            className="btn button"
            disabled={disabled}
            onClick={() => openWorkspace(workspace)}
          >
            내 NAS 작업공간 열기
          </button>
        ) : null
      ) : !connected && !openWorkspace ? null : !connected ? (
        <fieldset disabled={disabled}>
          <legend>내 NAS 계정으로 연결</legend>

          <Field label="NAS 아이디">
            <input ref={account} maxLength={255} autoComplete="off" />
          </Field>
          <Field label="NAS 비밀번호">
            <input
              ref={password}
              type="password"
              maxLength={1024}
              autoComplete="off"
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  if (!disabled) void connect();
                }
              }}
            />
          </Field>
          <button type="button" className="btn button" onClick={() => void connect()}>
            NAS 연결
          </button>
        </fieldset>
      ) : (
        <>
          <button
            type="button"
            className="btn button small"
            disabled={disabled}
            onClick={() => void disconnect()}
          >
            NAS 연결 끊기
          </button>
          <Field
            label="호수 폴더 이름"
            hint="편집국공유문서 / 기사집배신 / 사진 아래의 호수 이름을 입력하세요. 예: 1867호"
          >
            <input
              value={folder}
              maxLength={255}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  if (!disabled) void listPhotos();
                }
              }}
              onChange={(event) => {
                setFolder(event.target.value);
                setListing(undefined);
                setSelected([]);
                setError('');
              }}
              disabled={disabled}
            />
          </Field>
          <button
            type="button"
            className="btn button"
            disabled={disabled || !folder.trim()}
            onClick={() => void listPhotos()}
          >
            {loading ? 'NAS 목록을 가져오는 중…' : '사진 목록 보기'}
          </button>
          {listing && (
            <>
              <nav aria-label="현재 NAS 폴더">
                {[folder.trim(), ...parts].map((name, index) => (
                  <button
                    key={index}
                    type="button"
                    className="btn button small"
                    aria-current={index === parts.length ? 'location' : undefined}
                    disabled={disabled || index === parts.length}
                    onClick={() => void listPhotos(parts.slice(0, index).join('/'))}
                  >
                    {name}
                  </button>
                ))}
              </nav>
              {listing.page.folders.length > 0 && (
                <fieldset>
                  <legend>하위 폴더</legend>
                  {listing.page.folders.map((name) => (
                    <button
                      key={name}
                      type="button"
                      className="btn button small"
                      disabled={disabled}
                      onClick={() => void listPhotos([...parts, name].join('/'))}
                    >
                      {name}
                    </button>
                  ))}
                </fieldset>
              )}
              <fieldset>
                <legend>가져올 사진</legend>
                {listing.page.names.length === 0 && listing.page.next_offset === null && (
                  <p>이 위치에 직접 저장된 JPG / PNG 사진이 없습니다.</p>
                )}
                {listing.page.names.map((name) => {
                  const photo = selected.find(
                    (item) => item.subfolder === listing.subfolder && item.name === name,
                  );
                  return (
                    <label className="check-line" key={name}>
                      <input
                        type="checkbox"
                        checked={!!photo}
                        disabled={disabled}
                        onChange={(event) => {
                          const checked = event.target.checked;
                          setSelected((current) =>
                            checked
                              ? [...current, { subfolder: listing.subfolder, name }]
                              : current.filter((item) => item !== photo),
                          );
                        }}
                      />
                      {name}
                    </label>
                  );
                })}
              </fieldset>
              {listing.page.next_offset !== null && (
                <button
                  type="button"
                  className="btn button"
                  disabled={disabled}
                  onClick={() => void listPhotos(listing.subfolder, listing.page.next_offset ?? 0)}
                >
                  목록 더 보기
                </button>
              )}

              <button
                type="button"
                className="btn button"
                disabled={disabled || !selected.length}
                onClick={() => void importSelected()}
              >
                선택한 사진 가져오기{selected.length ? ' (' + selected.length + '장)' : ''}
              </button>
            </>
          )}
        </>
      )}
      <FormError message={error} />
    </details>
  );
}
