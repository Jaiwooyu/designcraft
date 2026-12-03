import type { Analysis, Article, Asset, Collection, Job, Template } from './editorial';

export type Workspace = {
  article: Collection<Article>;
  asset: Collection<Asset>;
  template: Collection<Template>;
  'edit-job': Collection<Job>;
  analysis: Collection<Analysis>;
};
export type ModalState =
  | null
  | { type: 'connection' | 'project' | 'article-package' | 'new-job' | 'analyze' | 'extract' }
  | { type: 'upload'; initialType?: string }
  | { type: 'article'; article?: Article }
  | { type: 'template'; asset?: string };
