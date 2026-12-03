import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiClient, ApiError } from '@/lib/api/client';
import {
  type Analysis,
  type Article,
  type Asset,
  type Capabilities,
  type Collection,
  type Job,
  type Kind,
  type Notice,
  type Policy,
  type Project,
  type Run,
  type Template,
} from '@/types/editorial';
import { useTheme } from '@/hooks/useTheme';
import { type Workspace, type ModalState } from '@/types/workspace';
import { type View, type Route } from '@/types/navigation';
import { views, routeFromHash } from '@/lib/navigation';

const blank = <T>(): Collection<T> => ({ items: [], total: 0, limit: 20, offset: 0 });
const initial = (): Workspace => ({
  article: blank(),
  asset: blank(),
  template: blank(),
  'edit-job': blank(),
  analysis: blank(),
});
const initialLimits: Record<Kind, number> = {
  article: 20,
  asset: 100,
  template: 100,
  'edit-job': 20,
  analysis: 20,
};

export function useWorkspace() {
  const { theme, toggleTheme } = useTheme();
  const [retry, setRetry] = useState(0);
  const api = useMemo(() => new ApiClient(), [retry]);
  const [caps, setCaps] = useState<Capabilities | null>(null);
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(true);
  const [projects, setProjects] = useState<Project[]>([]);
  const [project, setProject] = useState(() => sessionStorage.getItem('designcraft-project') || '');
  const [route, setRoute] = useState<Route>(routeFromHash);
  const [data, setData] = useState<Workspace>(initial);
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [limits, setLimits] = useState(initialLimits);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [modal, setModal] = useState<ModalState>(null);
  const [mobile, setMobile] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const busyRef = useRef(false);
  const lastNasActivity = useRef(0);
  const projectRef = useRef(project);
  projectRef.current = project;
  const connectedRef = useRef(connected);
  connectedRef.current = connected;
  const sequence = useRef(0);
  const dirty = useRef(false);
  const priorHash = useRef(window.location.hash);
  const markDirty = useCallback((value: boolean) => {
    dirty.current = value;
  }, []);
  useEffect(() => {
    if (notice?.tone !== 'success') return;
    const timer = setTimeout(() => setNotice(null), 8000);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    const changed = () => {
      if (dirty.current && !confirm('저장하지 않은 입력이 있습니다. 이동할까요?')) {
        history.replaceState(null, '', priorHash.current || '#/desk');
        return;
      }
      dirty.current = false;
      priorHash.current = window.location.hash;
      setRoute(routeFromHash());
      setMobile(false);
    };
    const unload = (e: BeforeUnloadEvent) => {
      if (dirty.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('hashchange', changed);
    window.addEventListener('beforeunload', unload);
    return () => {
      window.removeEventListener('hashchange', changed);
      window.removeEventListener('beforeunload', unload);
    };
  }, []);
  useEffect(() => {
    if (!connected || !caps?.okinews_nas_configured) return;
    const renewNas = (event: Event) => {
      if (!event.isTrusted || document.hidden) return;
      const time = Date.now();
      if (time - lastNasActivity.current < 60_000) return;
      lastNasActivity.current = time;
      void api.send('/api/nas/session', undefined, 'PUT').catch(() => {
        if (lastNasActivity.current === time) lastNasActivity.current = 0;
      });
    };
    document.addEventListener('pointerdown', renewNas, true);
    document.addEventListener('keydown', renewNas, true);
    return () => {
      document.removeEventListener('pointerdown', renewNas, true);
      document.removeEventListener('keydown', renewNas, true);
    };
  }, [api, caps?.okinews_nas_configured, connected]);

  const navigate = (view: View, id?: string) => {
    window.location.hash = view === 'job' ? `/jobs/${id}` : `/${view}`;
    setMobile(false);
  };
  const switchProject = (id: string, view: 'desk' | 'articles' | 'profile') => {
    dirty.current = false;
    setProject(id);
    sessionStorage.setItem('designcraft-project', id);
    setLimits(initialLimits);
    setData(initial());
    setPolicy(null);
    setJob(null);
    navigate(view);
  };
  const chooseProject = (id: string) => {
    if (dirty.current && !confirm('저장하지 않은 입력이 있습니다. 프로젝트를 바꿀까요?')) return;
    switchProject(id, 'desk');
  };

  useEffect(() => {
    const c = new AbortController();
    setConnecting(true);
    setConnected(false);
    Promise.all([
      api.get<Capabilities>('/api/capabilities', c.signal),
      api.get<Collection<Project>>('/api/projects?limit=100', c.signal),
    ])
      .then(([capabilities, response]) => {
        setCaps(capabilities);
        setProjects(response.items);
        setConnected(true);
        setNotice(null);
        if (!response.items.some((p) => p.id === projectRef.current)) {
          const id = response.items[0]?.id || '';
          setData(initial());
          setPolicy(null);
          setJob(null);
          setProject(id);
          sessionStorage.setItem('designcraft-project', id);
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) {
          setCaps(null);
          setNotice({ tone: 'error', message: e.message });
        }
      })
      .finally(() => {
        if (!c.signal.aborted) setConnecting(false);
      });
    return () => c.abort();
  }, [api]);

  const refresh = useCallback(
    async (signal?: AbortSignal, showLoading = false) => {
      if (!connected || !project) return;
      const requestProject = project;
      const order = ++sequence.current;
      if (showLoading) setLoading(true);
      async function collection<T>(kind: Kind): Promise<Collection<T>> {
        const items: T[] = [];
        let total = 0;
        do {
          const page = await api.get<Collection<T>>(
            `/api/projects/${requestProject}/resources?kind=${kind}&limit=${Math.min(100, limits[kind] - items.length)}&offset=${items.length}`,
            signal,
          );
          total = page.total;
          items.push(...page.items);
          if (!page.items.length) break;
        } while (items.length < Math.min(limits[kind], total));
        return { items, total, limit: limits[kind], offset: 0 };
      }
      try {
        const [article, asset, template, jobs, analysis, currentPolicy, projectList, currentJob] =
          await Promise.all([
            collection<Article>('article'),
            collection<Asset>('asset'),
            collection<Template>('template'),
            collection<Job>('edit-job'),
            collection<Analysis>('analysis'),
            api.get<Policy>(`/api/projects/${requestProject}/policy`, signal),
            api.get<Collection<Project>>('/api/projects?limit=100', signal),
            route.view === 'job' && route.id
              ? api.get<Job>(`/api/edit-jobs/${encodeURIComponent(route.id)}`, signal)
              : Promise.resolve(null),
          ]);
        if (requestProject !== projectRef.current || order !== sequence.current || signal?.aborted)
          return;
        setData({ article, asset, template, 'edit-job': jobs, analysis });
        setPolicy(currentPolicy);
        setProjects(projectList.items);
        if (currentJob) setJob(currentJob);
        return true;
      } catch (e) {
        if (!signal?.aborted && requestProject === projectRef.current) {
          setNotice({ tone: 'error', message: (e as Error).message });
          if (!(e instanceof ApiError) || e.status === 401 || e.status >= 500) {
            setConnected(false);
            setCaps(null);
          }
        }
        return false;
      } finally {
        if (order === sequence.current) setLoading(false);
      }
    },
    [api, connected, project, limits, route.view, route.id],
  );
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  useEffect(() => {
    setData(initial());
    setPolicy(null);
    setJob(null);
  }, [project]);
  useEffect(() => {
    const c = new AbortController();
    void refresh(c.signal, true);
    const timer = setInterval(() => {
      if (!document.hidden && !busyRef.current) void refresh(c.signal);
    }, 5000);
    return () => {
      c.abort();
      clearInterval(timer);
    };
  }, [refresh]);
  useEffect(() => {
    if (!connected || route.view !== 'job' || !route.id) return;
    const c = new AbortController();
    api
      .get<Job>(`/api/edit-jobs/${encodeURIComponent(route.id)}`, c.signal)
      .then((value) => {
        if (c.signal.aborted) return;
        setJob(value);
        if (value.project_id !== projectRef.current) {
          setProject(value.project_id);
          sessionStorage.setItem('designcraft-project', value.project_id);
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setNotice({ tone: 'error', message: e.message });
      });
    return () => c.abort();
  }, [route.view, route.id, connected, api]);
  const run: Run = useCallback(async (task, success) => {
    if (!connectedRef.current) {
      setNotice({ tone: 'error', message: '백엔드 연결을 먼저 확인해주세요.' });
      return false;
    }
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    try {
      await task();
      const refreshed = await refreshRef.current();
      if (success && refreshed !== false) setNotice({ tone: 'success', message: success });
      return true;
    } catch (error) {
      setNotice({ tone: 'error', message: (error as Error).message });
      if (error instanceof ApiError && error.status === 409) await refreshRef.current();
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, []);
  const open = (
    type:
      | 'project'
      | 'upload'
      | 'article-package'
      | 'new-job'
      | 'article'
      | 'template'
      | 'analyze'
      | 'extract',
  ) => {
    if (!connected) {
      setNotice({ tone: 'error', message: '백엔드 서버에 연결되지 않았습니다.' });
      return;
    }
    if (!project && type !== 'project' && type !== 'article') {
      setModal({ type: 'project' });
      return;
    }
    setModal({ type });
  };
  const openJob = (value: Job) => {
    setJob(value);
    navigate('job', value.id);
  };
  const more = (kind: Kind) => setLimits((p) => ({ ...p, [kind]: Math.min(p[kind] + 20, 2048) }));
  const currentProject = projects.find((p) => p.id === project);
  const viewName =
    route.view === 'job'
      ? '지면 편집 / 검수'
      : route.view === 'profile'
        ? '프로필'
        : views.find((v) => v[0] === route.view)?.[1] || '편집실';

  return {
    theme,
    toggleTheme,
    api,
    caps,
    setCaps,
    connected,
    connecting,
    projects,
    setProjects,
    project,
    route,
    data,
    setData,
    policy,
    job,
    loading,
    busy,
    notice,
    setNotice,
    modal,
    setModal,
    mobile,
    setMobile,
    sidebarOpen,
    setSidebarOpen,
    setRetry,
    markDirty,
    navigate,
    switchProject,
    chooseProject,
    refresh,
    run,
    open,
    openJob,
    more,
    currentProject,
    viewName,
  };
}
export type WorkspaceController = ReturnType<typeof useWorkspace>;
