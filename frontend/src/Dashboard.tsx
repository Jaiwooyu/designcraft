import {
  ArrowRight,
  Check,
  ChevronRight,
  Cpu,
  FileText,
  FolderOpen,
  Image,
  Layers3,
  Plus,
  Sparkles,
  Upload,
} from 'lucide-react';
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
  assets,
  templateTotal,
  newJob,
  newProject,
  hasProject,
  openJob,
  goArticles,
  goLibrary,
  uploadSources,
  uploadFonts,
  importArticles,
  configured,
  connectModel,
  more,
}: Props) {
  const [filter, setFilter] = useState('all');
  const working = jobs.items.filter((j) =>
    ['awaiting_plan', 'awaiting_input', 'queued', 'running'].includes(j.data.status),
  ).length;
  const waiting = jobs.items.filter((j) => j.data.status === 'succeeded').length;
  const shown = jobs.items.filter(
    (j) =>
      filter === 'all' ||
      (filter === 'review'
        ? j.data.status === 'succeeded'
        : ['awaiting_plan', 'awaiting_input', 'queued', 'running'].includes(j.data.status)),
  );
  const hasFonts = assets.items.some((a) => a.data.type === 'font');
  const hasSources = assets.items.some((a) => ['source', 'template'].includes(a.data.type));
  const acceptedJobs = jobs.items.filter((j) => j.data.status === 'accepted');
  const recent = articles.items.slice(0, 4);

  const stage1Done = hasFonts && hasSources && articles.total > 0;
  const stage2Done = jobs.total > 0;
  const stage3Done = waiting > 0 || acceptedJobs.length > 0;
  const stage4Done = acceptedJobs.length > 0;
  const completedStages =
    (stage1Done ? 1 : 0) + (stage2Done ? 1 : 0) + (stage3Done ? 1 : 0) + (stage4Done ? 1 : 0);
  const progressPercent = Math.round((completedStages / 4) * 100);

  return (
    <div className="editorial-desk">
      <div className="page-heading">
        <div>
          <span className="eyebrow">신문 편집 워크스페이스</span>
          <h1>지면 편집실</h1>
          <p>이번 호의 원고를 준비하고, 자동 조판된 지면을 실시간으로 검수하세요.</p>
        </div>
        <div className="heading-actions">
          {hasProject && (
            <button className="button" onClick={newJob}>
              <Plus size={16} />새 지면 만들기
            </button>
          )}
          <button className="button primary" onClick={hasProject ? importArticles : newProject}>
            {hasProject ? <Upload size={16} /> : <Plus size={16} />}
            {hasProject ? '기사·사진 ZIP 가져오기' : '신문 프로젝트 만들기'}
          </button>
        </div>
      </div>

      {/* Tremor-style 4-Step End-to-End Workflow Progress Tracker */}
      <section className="desk-tracker-card card" aria-label="지면 제작 단계">
        <div className="tracker-top">
          <div className="tracker-title-group">
            <span className="section-kicker">End-to-End 파이프라인</span>
            <h2>지면 제작 4단계 여정</h2>
          </div>
          <span className="tracker-badge">
            {completedStages}/4 단계 완료 ({progressPercent}%)
          </span>
        </div>
        <div
          className="tracker-bar"
          role="progressbar"
          aria-valuenow={progressPercent}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className={`tracker-segment ${stage1Done ? 'complete' : 'active'}`} />
          <div
            className={`tracker-segment ${stage2Done ? 'complete' : stage1Done ? 'active' : 'pending'}`}
          />
          <div
            className={`tracker-segment ${stage3Done ? 'complete' : stage2Done ? 'active' : 'pending'}`}
          />
          <div
            className={`tracker-segment ${stage4Done ? 'complete' : stage3Done ? 'active' : 'pending'}`}
          />
        </div>
        <div className="tracker-steps tracker-steps-4">
          <button
            type="button"
            className={`tracker-step ${stage1Done ? 'done' : 'current'}`}
            onClick={
              !hasProject
                ? newProject
                : !hasFonts || !hasSources
                  ? goLibrary
                  : articles.total > 0
                    ? goArticles
                    : importArticles
            }
          >
            <span className="tracker-step-icon">
              {stage1Done ? <Check size={14} /> : <span>1</span>}
            </span>
            <div className="tracker-step-copy">
              <strong>Assemble · 재료 구성</strong>
              <small>
                {stage1Done
                  ? `원고 ${articles.total}건 · 에셋 준비됨`
                  : !hasFonts || !hasSources
                    ? '폰트 및 템플릿 준비'
                    : '기사 폴더 ZIP 가져오기'}
              </small>
            </div>
          </button>
          <button
            type="button"
            className={`tracker-step ${stage2Done ? 'done' : stage1Done ? 'current' : ''}`}
            onClick={hasProject ? newJob : newProject}
          >
            <span className="tracker-step-icon">
              {stage2Done ? <Check size={14} /> : <span>2</span>}
            </span>
            <div className="tracker-step-copy">
              <strong>Compose · AI 조판 실행</strong>
              <small>
                {jobs.total > 0 ? `${jobs.total}개 지면 조판 작업` : '슬롯 배정 및 자동 조판'}
              </small>
            </div>
          </button>
          <button
            type="button"
            className={`tracker-step ${stage3Done ? 'done' : stage2Done ? 'current' : ''}`}
            onClick={() => {
              const target =
                jobs.items.find((j) => j.data.status === 'succeeded') || jobs.items[0];
              if (target) openJob(target);
              else if (hasProject) newJob();
              else newProject();
            }}
          >
            <span className="tracker-step-icon">
              {stage3Done ? <Check size={14} /> : <span>3</span>}
            </span>
            <div className="tracker-step-copy">
              <strong>Inspect · 검수 및 수정</strong>
              <small>
                {waiting > 0
                  ? `${waiting}개 지면 검수 대기 중`
                  : working > 0
                    ? `${working}개 지면 렌더링 중`
                    : '2-Up 비교 및 다회차 수정'}
              </small>
            </div>
          </button>
          <button
            type="button"
            className={`tracker-step ${stage4Done ? 'done' : stage3Done ? 'current' : ''}`}
            onClick={() => {
              const target = acceptedJobs[0] || jobs.items[0];
              if (target) openJob(target);
              else if (hasProject) newJob();
              else newProject();
            }}
          >
            <span className="tracker-step-icon">
              {stage4Done ? <Check size={14} /> : <span>4</span>}
            </span>
            <div className="tracker-step-copy">
              <strong>Sign-off · 최종 채택</strong>
              <small>
                {acceptedJobs.length > 0
                  ? `${acceptedJobs.length}개 지면 채택 완료`
                  : '검수 승인 및 ZIP 패키징'}
              </small>
            </div>
          </button>
        </div>
      </section>

      <div className="desk-columns">
        <div className="desk-main">
          {/* Tremor Manuscript Panel */}
          <section className="manuscript-panel card" aria-labelledby="manuscript-title">
            <div className="desk-panel-heading">
              <div>
                <span className="section-kicker">원고 바인더</span>
                <h2 id="manuscript-title">
                  이번 호 기사·사진 <span className="count-badge">{articles.total}</span>
                </h2>
                <p className="desk-panel-desc">지면에 배치할 원고와 사진 연결 상태를 확인합니다.</p>
              </div>
              {articles.total > 0 && (
                <button className="text-button" onClick={goArticles}>
                  원고 보관함 열기 <ArrowRight size={14} />
                </button>
              )}
            </div>

            {recent.length ? (
              <>
                <div className="desk-article-list">
                  {recent.map((article, index) => (
                    <button key={article.id} className="desk-article-row" onClick={goArticles}>
                      <span className="article-index">{String(index + 1).padStart(2, '0')}</span>
                      <span className="desk-article-copy">
                        <strong>{article.data.title}</strong>
                        <span className="desk-article-sub">
                          <span>{article.data.reporter || '기자명 미입력'}</span>
                          <i className="dot" />
                          <span className="stat-mono">
                            {article.data.body.length.toLocaleString()}자
                          </span>
                        </span>
                      </span>
                      <span className="desk-photo-badge">
                        <Image size={13} />
                        <span>{article.data.photos?.length || 0}</span>
                      </span>
                      <ChevronRight size={16} className="row-arrow" />
                    </button>
                  ))}
                </div>
                <div className="manuscript-foot">
                  <span>등록된 원고의 기사 중요도와 사진 캡션을 검토하세요.</span>
                  <button className="text-button" onClick={goArticles}>
                    원고 전체 확인 <ArrowRight size={14} />
                  </button>
                </div>
              </>
            ) : (
              <div className="manuscript-empty">
                <div className="document-symbol" aria-hidden="true">
                  <FileText size={32} strokeWidth={1.4} />
                </div>
                <h3>
                  {hasProject ? '기사 폴더를 한 번에 가져오세요' : '첫 신문 프로젝트를 준비하세요'}
                </h3>
                <p>
                  {hasProject
                    ? '원고와 사진이 담긴 폴더를 ZIP으로 올리면 기사별로 자동 분류됩니다.'
                    : '신문별로 공통 자료와 원고, 지면 편집 기록을 안전하게 보관합니다.'}
                </p>
                <button className="button" onClick={hasProject ? importArticles : newProject}>
                  {hasProject ? <Upload size={15} /> : <Plus size={15} />}
                  {hasProject ? 'ZIP 파일 선택하기' : '신문 프로젝트 만들기'}
                </button>
                <div className="format-list" aria-label="지원하는 원고 형식">
                  {['TXT', 'DOCX', 'HWP', 'HWPX'].map((format) => (
                    <span key={format}>{format}</span>
                  ))}
                  <span className="format-note">JPG·PNG 사진</span>
                </div>
              </div>
            )}
          </section>

          {/* Tremor Recent Jobs Section */}
          <section className="desk-jobs" aria-labelledby="jobs-title">
            <div className="section-heading">
              <div>
                <h2 id="jobs-title">
                  지면 편집 작업 <span className="count-badge">{jobs.total}</span>
                </h2>
                <p className="desk-panel-desc">
                  최근 조판 시도 및 PDF 검수 대기 중인 지면 목록입니다.
                </p>
              </div>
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
                <Layers3 size={24} strokeWidth={1.4} />
                <div>
                  <h3>
                    {filter === 'all' ? '아직 편집 작업이 없습니다' : '해당 상태의 작업이 없습니다'}
                  </h3>
                  <p>
                    {filter === 'all'
                      ? '원고와 템플릿을 준비한 뒤 새 지면을 만들 수 있습니다.'
                      : '다른 필터 조건을 선택하거나 새 지면을 생성하세요.'}
                  </p>
                </div>
                {hasProject && filter === 'all' && (
                  <button className="text-button" onClick={newJob}>
                    지면 만들기 <ArrowRight size={14} />
                  </button>
                )}
              </div>
            )}
            {(working > 0 || waiting > 0) && (
              <p className="loaded-note">상태별 개수는 현재 불러온 작업 기준입니다.</p>
            )}
            {jobs.items.length < jobs.total && (
              <button className="load-more" onClick={more}>
                작업 더 불러오기 ({jobs.items.length}/{jobs.total})
              </button>
            )}
          </section>
        </div>

        {/* Tremor Right Aside Bento Cards */}
        <aside className="desk-aside" aria-labelledby="preparation-title">
          <div className="aside-card card">
            <div className="aside-card-head">
              <span className="section-kicker">공통 에셋</span>
              <h3 id="preparation-title">공통 자료 준비</h3>
              <p>이 신문 프로젝트 전역에서 계속 사용하는 기본 자료입니다.</p>
            </div>
            <div className="preparation-list">
              <button onClick={uploadFonts} className="prep-item">
                <span className="prep-symbol" aria-hidden="true">
                  Aa
                </span>
                <div className="prep-copy">
                  <strong>공통 폰트</strong>
                  <small>TTF·OTF 또는 폰트 ZIP</small>
                </div>
                {hasFonts ? (
                  <span className="status-chip success">
                    <Check size={12} /> 등록됨
                  </span>
                ) : (
                  <span className="status-chip muted">+ 등록 필요</span>
                )}
              </button>

              <button onClick={uploadSources} className="prep-item">
                <span className="prep-symbol">
                  <FolderOpen size={16} />
                </span>
                <div className="prep-copy">
                  <strong>기존 신문 지면</strong>
                  <small>IDML 파일 또는 패키지 ZIP</small>
                </div>
                {hasSources ? (
                  <span className="status-chip success">
                    <Check size={12} /> 등록됨
                  </span>
                ) : (
                  <span className="status-chip muted">+ 등록 필요</span>
                )}
              </button>

              <button onClick={goLibrary} className="prep-item">
                <span className="prep-symbol">
                  <Layers3 size={16} />
                </span>
                <div className="prep-copy">
                  <strong>편집 템플릿</strong>
                  <small>
                    {templateTotal
                      ? `${templateTotal}개 템플릿 사용 가능`
                      : '원본 지면에서 추출하거나 등록'}
                  </small>
                </div>
                <span className="status-chip info">
                  {templateTotal > 0 ? `${templateTotal}개` : '확인'}
                </span>
              </button>
            </div>
            <div className="aside-card-foot">
              <button className="text-button" onClick={goLibrary}>
                자료·템플릿 라이브러리 <ArrowRight size={14} />
              </button>
            </div>
          </div>

          {/* Tremor Callout: AI Model Status */}
          <div className={`model-callout card ${configured ? 'configured' : 'manual'}`}>
            <div className="callout-top">
              <div className="callout-icon-wrap">
                {configured ? <Sparkles size={16} /> : <Cpu size={16} />}
              </div>
              <span className={`callout-badge ${configured ? 'badge-success' : 'badge-amber'}`}>
                {configured ? '● AI 모델 연결됨' : '○ 모델 연결 대기'}
              </span>
            </div>
            <h4>{configured ? 'LLM 자동 조판 준비 완료' : '배치 모델 미연결'}</h4>
            <p>
              {configured
                ? '지면 생성 시 AI 모델이 원고 분량과 지면 규격에 맞춰 레이아웃 계획을 자동 수립합니다.'
                : 'OpenAI 또는 Anthropic API 키를 연결하면 자동 편집을 시작할 수 있습니다.'}
            </p>
            <button className="text-button" onClick={connectModel}>
              {configured ? '연결 설정' : 'API 키 연결하기'} <ArrowRight size={14} />
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
