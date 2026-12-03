import { useEffect, useState, type ReactNode } from 'react';
import { Image, Plus, Search, Trash2, Upload } from 'lucide-react';
import {
  type Article,
  type ArticleList,
  type ArticleSort,
  type Collection,
  type Run,
} from '@/types/editorial';
import { Empty } from '@/components/ui/Empty';
import { FormError } from '@/components/ui/FormError';
import { useApi } from '@/hooks/useApi';

export default function ArticlesPage({
  project,
  articles,
  create,
  importArticles,
  nasImport,
  edit,
  run,
}: {
  project: string;
  articles: Collection<Article>;
  create: () => void;
  importArticles: () => void;
  nasImport?: ReactNode;
  edit: (article: Article) => void;
  run: Run;
}) {
  const api = useApi();
  const [query, setQuery] = useState('');
  const [issue, setIssue] = useState('');
  const [sort, setSort] = useState<ArticleSort>('registered');
  const [limit, setLimit] = useState(20);
  const [result, setResult] = useState<{ key: string; page: ArticleList }>();
  const [error, setError] = useState<{ key: string; message: string }>();
  const key = JSON.stringify([project, query, issue, sort]);
  const page = result?.key === key ? result.page : undefined;
  const message = error?.key === key ? error.message : '';
  const options = result?.page;
  const filtered = !!(query.trim() || issue);

  useEffect(() => {
    if (!project) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      api.listArticles(project, { query, issue, sort }, limit, controller.signal).then(
        (page) => {
          if (controller.signal.aborted) return;
          setResult({ key, page });
          setError(undefined);
        },
        (cause) => {
          if (!controller.signal.aborted) setError({ key, message: (cause as Error).message });
        },
      );
    }, 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [api, project, query, issue, sort, limit, key, articles]);
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>원고 보관함</h1>
        </div>
        <div className="heading-actions">
          <button className="btn button" onClick={importArticles}>
            <Upload size={17} />
            기사 ZIP 가져오기
          </button>
          <button className="btn button primary" onClick={create}>
            <Plus size={17} />새 원고 등록
          </button>
        </div>
      </div>
      {nasImport}
      <div className="list-toolbar">
        <strong>{filtered ? '검색 결과' : '전체 원고'}</strong>
        <div className="article-list-controls">
          <label className="search">
            <Search size={17} />
            <input
              aria-label="원고 검색"
              value={query}
              maxLength={256}
              onChange={(event) => {
                setQuery(event.target.value);
                setLimit(20);
              }}
              placeholder="원고 검색"
            />
          </label>
          <select
            aria-label="호수 필터"
            value={issue}
            onChange={(event) => {
              setIssue(event.target.value);
              setLimit(20);
            }}
          >
            <option value="">전체 호수</option>
            {options?.issues.map((number) => (
              <option key={number} value={number}>
                {number}호
              </option>
            ))}
            {(options?.has_unassigned || issue === 'unassigned') && (
              <option value="unassigned">호수 미지정</option>
            )}
          </select>
          <select
            aria-label="원고 정렬"
            value={sort}
            onChange={(event) => {
              setSort(event.target.value as ArticleSort);
              setLimit(20);
            }}
          >
            <option value="registered">등록 최신순</option>
            <option value="issue-desc">최신호 순</option>
            <option value="issue-asc">오래된호 순</option>
          </select>
        </div>
      </div>
      <FormError message={message} />
      {project && !page && !message ? (
        <p className="hint" role="status">
          원고 목록을 불러오는 중…
        </p>
      ) : page?.items.length ? (
        <div className="article-grid">
          {page.items.map((a) => (
            <article className="article-card" key={a.id}>
              <div className="article-topline">
                <span className="tag">
                  {a.data.importance === 'lead'
                    ? '주기사'
                    : a.data.importance === 'brief'
                      ? '짧은 기사'
                      : '기사'}
                </span>
                <button
                  className="icon-button"
                  aria-label={`${a.data.title} 삭제`}
                  onClick={() => {
                    if (
                      confirm('이 원고를 삭제할까요? 작업에서 참조 중인 원고는 삭제할 수 없습니다.')
                    )
                      void run(() => api.remove(a.id), '원고를 삭제했습니다.');
                  }}
                >
                  <Trash2 size={16} />
                </button>
              </div>
              <button className="article-open" onClick={() => edit(a)}>
                <h2>{a.data.title}</h2>
                {a.data.subtitle && <h3>{a.data.subtitle}</h3>}
                <p>{a.data.body.slice(0, 220)}</p>
              </button>
              <div className="article-meta">
                {a.data.nas_issue && <span>{a.data.nas_issue}호</span>}
                <span>{a.data.reporter || '기자명 미입력'}</span>
                <span>{a.data.body.length.toLocaleString()}자</span>
                <span>
                  <Image size={14} />
                  {a.data.photos?.length || 0}
                </span>
              </div>
              <button className="article-edit" onClick={() => edit(a)}>
                원고 확인·수정
              </button>
            </article>
          ))}
        </div>
      ) : (
        !message && (
          <Empty title={filtered ? '조건에 맞는 원고가 없습니다.' : '아직 등록된 원고가 없습니다.'}>
            {filtered
              ? '검색어나 호수 필터를 바꿔보세요.'
              : '기사·사진 폴더를 ZIP으로 올리거나 원고를 직접 입력하세요.'}
          </Empty>
        )
      )}
      {page && page.items.length < page.total && (
        <button
          className="load-more"
          disabled={!message && page.limit < limit}
          onClick={() => setLimit((current) => current + 20)}
        >
          원고 더 불러오기 ({page.items.length}/{page.total})
        </button>
      )}
    </>
  );
}
