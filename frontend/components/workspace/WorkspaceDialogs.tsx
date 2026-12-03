import { type Capabilities } from '@/types/editorial';
import { AnalysisDialog } from '@/components/library/AnalysisDialog';
import { ArticleEditor } from '@/components/articles/ArticleEditor';
import { ArticlePackageModal } from '@/components/articles/ArticlePackageModal';
import { ConnectionModal } from '@/components/settings/ConnectionModal';
import { EditWizard } from '@/components/editorial/EditWizard';
import { ProjectModal } from '@/components/projects/ProjectModal';
import { TemplateEditor } from '@/components/library/TemplateEditor';
import { UploadModal } from '@/components/library/UploadModal';
import { type WorkspaceController } from '@/hooks/useWorkspace';

export function WorkspaceDialogs({ workspace }: { workspace: WorkspaceController }) {
  const {
    api,
    caps,
    setCaps,
    connected,
    projects,
    setProjects,
    project,
    data,
    busy,
    modal,
    setModal,
    setRetry,
    navigate,
    switchProject,
    chooseProject,
    run,
    openJob,
  } = workspace;
  const common = { run, busy, close: () => setModal(null) };
  return (
    <>
      {modal?.type === 'connection' && (
        <ConnectionModal
          connected={connected}
          modelChanged={async () => setCaps(await api.get<Capabilities>('/api/capabilities'))}
          close={common.close}
          retry={() => setRetry((n) => n + 1)}
        />
      )}
      {modal?.type === 'project' && (
        <ProjectModal
          {...common}
          saved={(value) => {
            setProjects((p) => [value, ...p]);
            chooseProject(value.id);
          }}
        />
      )}
      {modal?.type === 'upload' && project && (
        <UploadModal
          {...common}
          project={project}
          maxBytes={caps?.max_upload_bytes || 2 * 1024 * 1024 * 1024}
          initialType={modal.initialType}
        />
      )}
      {modal?.type === 'article-package' && project && (
        <ArticlePackageModal
          {...common}
          project={project}
          maxBytes={caps?.max_upload_bytes || 2 * 1024 * 1024 * 1024}
          done={() => {
            setModal(null);
            navigate('articles');
          }}
        />
      )}
      {modal?.type === 'article' && (
        <ArticleEditor
          nasConfigured={!!caps?.okinews_nas_configured}
          {...common}
          project={project}
          assets={data.asset.items}
          article={modal.article}
          openNasWorkspace={(id) => switchProject(id, 'articles')}
          leaveNasWorkspace={() => {
            setModal(null);
            switchProject(projects.find((item) => item.id !== project)?.id || '', 'articles');
            setRetry((value) => value + 1);
          }}
        />
      )}
      {modal?.type === 'template' && project && (
        <TemplateEditor
          {...common}
          project={project}
          assets={data.asset.items}
          initialAsset={modal.asset}
        />
      )}
      {(modal?.type === 'analyze' || modal?.type === 'extract') && project && (
        <AnalysisDialog {...common} project={project} assets={data.asset.items} />
      )}
      {modal?.type === 'new-job' && project && (
        <EditWizard
          {...common}
          project={project}
          articles={data.article.items}
          templates={data.template.items}
          saved={openJob}
        />
      )}
    </>
  );
}
