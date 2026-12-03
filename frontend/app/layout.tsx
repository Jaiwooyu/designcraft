import { ClientContext } from '@/lib/api/context';
import { useWorkspace } from '@/hooks/useWorkspace';
import { WorkspaceDialogs } from '@/components/workspace/WorkspaceDialogs';
import WorkspaceLayout from './(workspace)/layout';
import Page from './page';

export default function RootLayout() {
  const workspace = useWorkspace();
  return (
    <ClientContext.Provider value={workspace.api}>
      <WorkspaceLayout workspace={workspace} dialogs={<WorkspaceDialogs workspace={workspace} />}>
        <Page workspace={workspace} />
      </WorkspaceLayout>
    </ClientContext.Provider>
  );
}
