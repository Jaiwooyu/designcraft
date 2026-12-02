import { ChevronRight, FileText, FolderOpen, Plus, Upload } from 'lucide-react';
import { useState } from 'react';
import type { Article, Asset, Collection, Job } from './api/client';
import { JobCard } from './views';

type Props = {
  jobs: Collection<Job>;
  articles: Collection<Article>;
  assets: Collection<Asset>;
  templateTotal: number;
  newJob: () => void;
  newProject: () => void;
  hasProject: boolean;
  openJob: (job: Job) => void;
  goArticles: () => void;
  goLibrary: () => void;
  uploadSources: () => void;
  uploadFonts: () => void;
  importArticles: () => void;
  configured: boolean;
  connectModel: () => void;
  more: () => void;
};

export function Dashboard({
  jobs,
  articles,
  newJob,
  newProject,
  hasProject,
  openJob,
  goArticles,
  goLibrary,
  uploadSources,
  uploadFonts,
  importArticles,
  more,
}: Props) {
  const [filter, setFilter] = useState('all');
  const working = jobs.items.filter((job) =>
    ['awaiting_plan', 'awaiting_input', 'queued', 'running'].includes(job.data.status),
  ).length;
  const waiting = jobs.items.filter((job) => job.data.status === 'succeeded').length;
  const shown = jobs.items.filter((job) =>
    filter === 'working'
      ? ['awaiting_plan', 'awaiting_input', 'queued', 'running'].includes(job.data.status)
      : filter === 'review'
        ? job.data.status === 'succeeded'
        : true,
  );

  return (
    <div className="editorial-desk">
      <div className="page-heading">
        <h1>지면 편집실</h1>
        <div className="heading-actions">
          {hasProject && (
            <button className="button" onClick={newJob}>
              <Plus size={18} />새 지면 만들기
            </button>
          )}
          <button className="button primary" onClick={hasProject ? importArticles : newProject}>
            {hasProject ? <Upload size={18} /> : <Plus size={18} />}
            {hasProject ? '기사 ZIP 가져오기' : '신문 프로젝트 만들기'}
          </button>
        </div>
      </div>

      <div className="desk-main">
        <section className="manuscript-panel card" aria-labelledby="manuscript-title">
          <div className="desk-panel-heading">
            <h2 id="manuscript-title">이번 호 기사</h2>
            {hasProject && (
              <button className="text-button" onClick={goArticles}>
                원고 보관함 열기
              </button>
            )}
          </div>
          {articles.items.length ? (
            <div className="desk-article-list">
              {articles.items.slice(0, 3).map((article) => (
                <button key={article.id} className="desk-article-row" onClick={goArticles}>
                  <span className="desk-article-copy">
                    <strong>{article.data.title}</strong>
                    <span className="desk-article-sub">
                      {article.data.reporter || '기자명 미입력'} /{' '}
                      {article.data.body.length.toLocaleString()}자
                    </span>
                  </span>
                  <span className="desk-photo-badge">
                    사진 {article.data.photos?.length || 0}장
                  </span>
                  <ChevronRight size={18} className="row-arrow" />
                </button>
              ))}
            </div>
          ) : (
            <div className="manuscript-empty">
              <FileText size={28} strokeWidth={1.7} />
              <h3>
                {hasProject ? '아직 등록된 원고가 없습니다.' : '신문 프로젝트를 만들어주세요.'}
              </h3>
              <button className="button" onClick={hasProject ? importArticles : newProject}>
                {hasProject ? <Upload size={18} /> : <Plus size={18} />}
                {hasProject ? '기사 ZIP 가져오기' : '신문 프로젝트 만들기'}
              </button>
            </div>
          )}
        </section>

        <section className="desk-jobs" aria-labelledby="jobs-title">
          <div className="section-heading">
            <h2 id="jobs-title">
              지면 편집 작업 <span>{jobs.total}</span>
            </h2>
            <div className="segmented" aria-label="작업 상태 필터">
              {[
                ['all', '전체'],
                ['working', `진행 중 ${working}`],
                ['review', `검수 대기 ${waiting}`],
              ].map(([key, label]) => (
                <button
                  key={key}
                  className={filter === key ? 'active' : ''}
                  aria-pressed={filter === key}
                  onClick={() => setFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {shown.length ? (
            <div className="job-grid">
              {shown.map((job) => (
                <JobCard key={job.id} job={job} open={() => openJob(job)} />
              ))}
            </div>
          ) : (
            <div className="desk-jobs-empty card">
              <FileText size={28} strokeWidth={1.7} />
              <h3>
                {filter === 'all' ? '아직 편집 작업이 없습니다.' : '해당 상태의 작업이 없습니다.'}
              </h3>
              {hasProject && filter === 'all' && (
                <button className="button" onClick={newJob}>
                  <Plus size={18} />새 지면 만들기
                </button>
              )}
            </div>
          )}
          {jobs.items.length < jobs.total && (
            <>
              <p className="loaded-note">상태별 개수는 현재 불러온 작업 기준입니다.</p>
              <button className="load-more" onClick={more}>
                작업 더 불러오기 ({jobs.items.length}/{jobs.total})
              </button>
            </>
          )}
        </section>
        {hasProject && !articles.total && (
          <details className="workspace-tools">
            <summary>
              <FolderOpen size={16} />
              공통 자료 준비
            </summary>
            <div className="heading-actions">
              <button className="button" onClick={uploadFonts}>
                공통 폰트 등록
              </button>
              <button className="button" onClick={uploadSources}>
                IDML·패키지 ZIP 등록
              </button>
              <button className="button" onClick={goLibrary}>
                자료·템플릿 열기
              </button>
            </div>
          </details>
        )}
      </div>
    </div>
  );
}
