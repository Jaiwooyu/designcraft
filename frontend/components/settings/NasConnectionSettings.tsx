import { useRef, useState } from 'react';
import { Field } from '@/components/ui/Field';
import { FormError } from '@/components/ui/FormError';
import { useApi } from '@/hooks/useApi';
import { useNasSession } from '@/hooks/useNasSession';
import type { Schema } from '@/types/editorial';
import '@/components/articles/NasPhotoImport.css';

export function NasConnectionSettings({ busy, changed }: { busy: boolean; changed: () => void }) {
  const api = useApi();
  const { connected, checking, error: sessionError, setConnected } = useNasSession();
  const account = useRef<HTMLInputElement>(null);
  const password = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const disabled = busy || pending || checking;

  async function login() {
    const name = account.current?.value.trim();
    const input = password.current;
    if (!name || !input?.value) {
      setError('NAS 아이디와 비밀번호를 입력해주세요.');
      return;
    }
    setPending(true);
    setError('');
    const request = api.send<Schema['NasSessionState']>('/api/nas/session', {
      account: name,
      password: input.value,
    });
    input.value = '';
    try {
      const state = await request;
      setConnected(state.connected);
      changed();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'NAS에 연결하지 못했습니다.');
    } finally {
      setPending(false);
    }
  }

  async function logout() {
    setPending(true);
    setError('');
    try {
      await api.send('/api/nas/session', undefined, 'DELETE');
      setConnected(false);
      changed();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'NAS 연결을 종료하지 못했습니다.');
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="nas-settings" aria-labelledby="nas-settings-title">
      <div className="nas-settings-heading">
        <h2 id="nas-settings-title">NAS 연결</h2>
      </div>
      {connected ? (
        <button type="button" className="button" disabled={disabled} onClick={() => void logout()}>
          {pending ? '연결 해제 중…' : 'NAS 연결 끊기'}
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
                  if (!disabled) void login();
                }
              }}
            />
          </Field>
          <button type="button" className="button primary" onClick={() => void login()}>
            {pending ? '연결 중…' : 'NAS 연결'}
          </button>
        </fieldset>
      )}
      <FormError message={error || sessionError} />
    </section>
  );
}
