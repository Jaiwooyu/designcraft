import type { components } from './api';

export type Schema = components['schemas'];
export type Resource<T> = {
  id: string;
  project_id: string;
  kind: string;
  version: number;
  created_at: string;
  updated_at: string;
  data: T;
};
export type Project = Resource<Schema['ProjectInput']>;
export type Article = Resource<Schema['ArticleInput']>;
export type Asset = Resource<Schema['AssetData']>;
export type Template = Resource<Schema['TemplateInput']>;
export type Job = Resource<Schema['EditJobData']>;
export type Analysis = Resource<Schema['AnalysisData']>;
export type Policy = { id: string; version: number; data: Schema['PolicyData'] };
export type ArticleImportResult = Schema['ArticleImportResult'];
export type NasImportResult = Schema['NasImportResult'];
export type ArticleList = Schema['ArticleList'];
export type ArticleSort = 'registered' | 'issue-desc' | 'issue-asc';
export type FileInfo = Schema['FileInfo'];
export type Attempt = Schema['AttemptData'];
export type Kind = 'article' | 'asset' | 'template' | 'edit-job' | 'analysis';
export type Collection<T> = { items: T[]; total: number; limit: number; offset: number };
export type Capabilities = {
  model: { configured: boolean; adapter: string };
  cli_available: boolean;
  renderer_available: boolean;
  pdf_preview_available: boolean;
  max_upload_bytes: number;
  okinews_nas_configured?: boolean;
};

export type Notice = { tone: 'success' | 'error'; message: string } | null;
export type Run = (task: () => Promise<unknown>, success?: string) => Promise<boolean>;

export type Identity = {
  issue: number;
  printed_page: number;
  section: string;
  publication_date: string;
};
