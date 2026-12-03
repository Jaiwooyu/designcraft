import { LoaderCircle } from 'lucide-react';
import { type Asset } from '@/types/editorial';
import { Empty } from '@/components/ui/Empty';
import { NasPhotoImport } from '@/components/articles/NasPhotoImport';
import { type WorkspaceController } from '@/hooks/useWorkspace';
import DeskPage from '@/app/(workspace)/desk/page';
import ArticlesPage from '@/app/(workspace)/articles/page';
import LibraryPage from '@/app/(workspace)/library/page';
import PolicyPage from '@/app/(workspace)/policy/page';
import JobPage from '@/app/(workspace)/jobs/[id]/page';
import HistoryPage from '@/app/(workspace)/history/page';
import ProfilePage from '@/app/(workspace)/profile/page';

export default function Page({ workspace }: { workspace: WorkspaceController }) {
  const {
    api,
    caps,
    connected,
    projects,
    project,
    route,
    data,
    setData,
    policy,
    job,
    loading,
    busy,
    setModal,
    setRetry,
    markDirty,
    navigate,
    switchProject,
    run,
    open,
    openJob,
    more,
  } = workspace;
  return loading && project && !policy ? (
    <div className="loading main-loading">
      <LoaderCircle className="spin" />
      워크스페이스를 불러오고 있습니다.
    </div>
  ) : route.view === 'job' ? (
    job && job.id === route.id?.replaceAll('-', '') ? (
      <JobPage
        key={job.id}
        job={job}
        caps={caps}
        run={run}
        busy={busy}
        back={() => navigate('desk')}
        onDirty={markDirty}
        connectModel={() => setModal({ type: 'connection' })}
      />
    ) : (
      <Empty
        title="편집 작업을 불러오고 있습니다."
        action={
          <button className="btn button" onClick={() => navigate('desk')}>
            편집실로 돌아가기
          </button>
        }
      >
        연결 상태와 선택한 작업을 확인해주세요.
      </Empty>
    )
  ) : route.view === 'articles' ? (
    <ArticlesPage
      key={project}
      project={connected ? project : ''}
      articles={data.article}
      create={() => open('article')}
      importArticles={() => open('article-package')}
      edit={(article) => setModal({ type: 'article', article })}
      run={run}
    />
  ) : route.view === 'profile' ? (
    <ProfilePage
      nasSettings={
        caps?.okinews_nas_configured && (
          <NasPhotoImport
            automatic
            project={project}
            busy={busy}
            run={run}
            openWorkspace={(id) => switchProject(id, 'profile')}
            leaveWorkspace={() => {
              switchProject(projects.find((item) => item.id !== project)?.id || '', 'profile');
              setRetry((value) => value + 1);
            }}
            canLeaveWorkspace={() => true}
          />
        )
      }
    />
  ) : route.view === 'library' ? (
    <LibraryPage
      assets={data.asset}
      templates={data.template}
      analyses={data.analysis}
      upload={() => open('upload')}
      uploadFonts={() => setModal({ type: 'upload', initialType: 'font' })}
      newTemplate={() => open('template')}
      analyze={() => open('analyze')}
      busy={busy}
      run={run}
      more={more}
      importTemplate={(analysis) =>
        void run(async () => {
          const asset = await api.send<Asset>(`/api/projects/${project}/assets/from-analysis`, {
            analysis_id: analysis.id,
            filename: 'template.idml',
          });
          setData((d) => ({
            ...d,
            asset: { ...d.asset, items: [asset, ...d.asset.items] },
          }));
          setModal({ type: 'template', asset: asset.id });
        }, '추출한 IDML을 편집 자료로 등록했습니다.')
      }
    />
  ) : route.view === 'policy' ? (
    policy && project ? (
      <PolicyPage
        key={project}
        project={project}
        policy={policy}
        run={run}
        busy={busy}
        onDirty={markDirty}
      />
    ) : (
      <Empty
        title="프로젝트를 먼저 선택해주세요."
        action={
          <button className="btn button" onClick={() => open('project')}>
            프로젝트 만들기
          </button>
        }
      ></Empty>
    )
  ) : route.view === 'history' ? (
    <HistoryPage jobs={data['edit-job']} openJob={openJob} more={() => more('edit-job')} />
  ) : (
    <DeskPage
      jobs={data['edit-job']}
      articles={data.article}
      assets={data.asset}
      templateTotal={data.template.total}
      newJob={() => open('new-job')}
      newProject={() => open('project')}
      hasProject={!!project}
      openJob={openJob}
      goArticles={() => navigate('articles')}
      goLibrary={() => navigate('library')}
      uploadSources={() => open('upload')}
      uploadFonts={() =>
        connected && project ? setModal({ type: 'upload', initialType: 'font' }) : open('upload')
      }
      importArticles={() => open('article-package')}
      configured={!!caps?.model.configured}
      connectModel={() => setModal({ type: 'connection' })}
      more={() => more('edit-job')}
    />
  );
}
