import { type Asset } from '@/types/editorial';
import { type Common } from '@/types/forms';
import { AnalysisDialog } from '@/components/library/AnalysisDialog';

export function TemplateEditor({
  project,
  assets,
  initialAsset,
  close,
  run,
  busy,
}: Common & { project: string; assets: Asset[]; initialAsset?: string }) {
  return (
    <AnalysisDialog
      project={project}
      assets={assets}
      initialSource={initialAsset}
      close={close}
      run={run}
      busy={busy}
    />
  );
}
