import {
  AlertCircle,
  BookOpen,
  Check,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Settings2,
  Sun,
  X,
} from 'lucide-react';
import { type WorkspaceController } from '@/hooks/useWorkspace';
import { type ReactNode } from 'react';
import { views } from '@/lib/navigation';

export default function WorkspaceLayout({
  workspace,
  children,
  dialogs,
}: {
  workspace: WorkspaceController;
  children: ReactNode;
  dialogs: ReactNode;
}) {
  const {
    theme,
    toggleTheme,
    caps,
    connected,
    connecting,
    projects,
    project,
    route,
    loading,
    busy,
    notice,
    setNotice,
    setModal,
    mobile,
    setMobile,
    sidebarOpen,
    setSidebarOpen,
    setRetry,
    navigate,
    chooseProject,
    refresh,
    open,
    currentProject,
    viewName,
  } = workspace;
  return (
    <div className={`app-shell ${sidebarOpen ? '' : 'sidebar-collapsed'}`}>
      <a
        href="#main"
        className="skip-link"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('main')?.focus();
        }}
      >
        본문으로 건너뛰기
      </a>
      <button
        className={`sidebar-scrim ${mobile ? 'visible' : ''}`}
        aria-label="메뉴 닫기"
        onClick={() => setMobile(false)}
      />
      <aside id="workspace-navigation" className={`sidebar ${mobile ? 'open' : ''}`}>
        <div className="brand">
          <span className="brand-mark">
            <span />
            <span />
          </span>
          <strong>
            DesignCraft<span>신문 편집실</span>
          </strong>
        </div>
        <label className="project-label" htmlFor="project-select">
          신문 프로젝트
        </label>
        <div className="project-switch">
          <div className="project-symbol">
            <BookOpen size={18} />
          </div>
          <select
            id="project-select"
            aria-label="신문 프로젝트"
            value={project}
            onChange={(e) => chooseProject(e.target.value)}
            disabled={!connected || busy}
          >
            <option value="">프로젝트 선택</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.data.name}
              </option>
            ))}
          </select>
          <button
            className="icon-button"
            aria-label="새 프로젝트"
            disabled={busy}
            onClick={() => open('project')}
          >
            <Plus size={16} />
          </button>
        </div>
        <span className="nav-label">워크스페이스</span>
        <nav aria-label="주 메뉴">
          {views.map(([key, title, Icon]) => (
            <a
              href={`#/${key}`}
              className={
                route.view === key || (key === 'desk' && route.view === 'job') ? 'active' : ''
              }
              key={key}
              aria-current={
                route.view === key || (key === 'desk' && route.view === 'job') ? 'page' : undefined
              }
              onClick={(event) => {
                event.preventDefault();
                if (!busy) navigate(key);
              }}
              aria-disabled={busy}
            >
              <Icon size={19} />
              <span>{title}</span>
            </a>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="model-status" role="status">
            <span className="model-status-indicator" aria-hidden="true">
              <span className={caps?.model.configured ? 'connected-dot' : 'offline-dot'} />
            </span>
            <span>{caps?.model.configured ? '편집 모델 연결됨' : '모델 연결 대기'}</span>
          </div>
          <button className="connection-link" onClick={() => setModal({ type: 'connection' })}>
            <Settings2 size={17} />
            모델 연결 설정
          </button>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <span className="mobile-brand">DesignCraft</span>
          <div className="breadcrumbs">
            <button
              className="icon-button mobile-menu"
              aria-label="메뉴 열기"
              aria-expanded={mobile}
              aria-controls="workspace-navigation"
              onClick={() => setMobile(true)}
            >
              <Menu size={20} />
            </button>
            <button
              type="button"
              className="icon-button desktop-sidebar-toggle"
              aria-label={sidebarOpen ? '왼쪽 메뉴 접기' : '왼쪽 메뉴 열기'}
              aria-expanded={sidebarOpen}
              aria-controls="workspace-navigation"
              title={sidebarOpen ? '왼쪽 메뉴 접기' : '왼쪽 메뉴 열기'}
              onClick={() => setSidebarOpen((v) => !v)}
            >
              {sidebarOpen ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
            </button>
            <span>{currentProject?.data.name || '워크스페이스'}</span>
            <span className="breadcrumb-divider">/</span>
            <strong>{viewName}</strong>
          </div>
          <div className="topbar-actions">
            <button
              type="button"
              className="icon-button theme-toggle"
              aria-label={theme === 'light' ? '다크 모드로 전환' : '라이트 모드로 전환'}
              title={theme === 'light' ? '다크 모드로 전환' : '라이트 모드로 전환'}
              onClick={toggleTheme}
            >
              {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
            </button>
            <button
              className="icon-button"
              aria-label="새로고침"
              disabled={busy || connecting}
              onClick={() => (connected ? void refresh(undefined, true) : setRetry((n) => n + 1))}
            >
              <RefreshCw size={17} className={loading ? 'spin' : ''} />
            </button>
            <button
              type="button"
              className="avatar"
              aria-label="프로필"
              onClick={() => navigate('profile')}
            >
              편
            </button>
          </div>
        </header>
        <main id="main" tabIndex={-1}>
          <div className="content">
            {notice && (
              <div
                className={`notice ${notice.tone}`}
                role={notice.tone === 'error' ? 'alert' : 'status'}
              >
                {notice.tone === 'error' ? <AlertCircle size={18} /> : <Check size={18} />}
                <span>{notice.message}</span>
                <button
                  className="icon-button"
                  aria-label="알림 닫기"
                  onClick={() => setNotice(null)}
                >
                  <X size={17} />
                </button>
              </div>
            )}
            {children}
          </div>
          <footer className="main-footer">
            <span>DesignCraft 편집실</span>
            <span>사용자 정책, 원본 관찰, 작업 기록을 각각 보존합니다.</span>
          </footer>
        </main>
      </div>
      {dialogs}
    </div>
  );
}
