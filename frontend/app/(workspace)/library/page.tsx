import { AdSlotSwitches } from '@/components/library/AdSlotSwitches';
import { adDefaults, pageGroups } from '@/components/library/AdSlotSwitches';
import { useState } from 'react';
import { Download, FileText, Layers3, Plus, Trash2, Upload, WandSparkles } from 'lucide-react';
import { assetTypes, bytes, dateLabel, isActive } from '@/lib/api/client';
import {
  type Analysis,
  type Asset,
  type Collection,
  type Run,
  type Template,
} from '@/types/editorial';
import { AssetImage } from '@/components/ui/AssetImage';
import { Badge } from '@/components/ui/Badge';
import { DownloadFiles } from '@/components/ui/DownloadFiles';
import { Empty } from '@/components/ui/Empty';
import { Field } from '@/components/ui/Field';
import { JsonViewer } from '@/components/ui/JsonViewer';
import { useApi } from '@/hooks/useApi';

export default function LibraryPage({
  assets,
  templates,
  analyses,
  upload,
  uploadFonts,
  newTemplate,
  analyze,
  busy,
  importTemplate,
  run,
  more,
}: {
  assets: Collection<Asset>;
  templates: Collection<Template>;
  analyses: Collection<Analysis>;
  upload: () => void;
  uploadFonts: () => void;
  newTemplate: () => void;
  analyze: () => void;
  busy: boolean;
  importTemplate: (analysis: Analysis) => void;
  run: Run;
  more: (kind: 'asset' | 'template' | 'analysis') => void;
}) {
  const api = useApi();
  const [tab, setTab] = useState('assets');
  const [pageFilter, setPageFilter] = useState('all');
  const [filter, setFilter] = useState('all');
  const [json, setJson] = useState<{ title: string; path: string } | null>(null);
  const shown = assets.items.filter((a) => filter === 'all' || a.data.type === filter);
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>자료</h1>
        </div>
        <div className="heading-actions">
          <button className="btn button" onClick={uploadFonts}>
            공통 폰트 등록
          </button>
          <button className="btn button primary" onClick={upload}>
            <Upload size={17} />
            IDML · 패키지 ZIP 등록
          </button>
        </div>
      </div>
      <div className="tabs">
        <button className={tab === 'assets' ? 'active' : ''} onClick={() => setTab('assets')}>
          자료 <span>{assets.total}</span>
        </button>
        <button className={tab === 'templates' ? 'active' : ''} onClick={() => setTab('templates')}>
          템플릿 <span>{templates.total}</span>
        </button>
        <button className={tab === 'analysis' ? 'active' : ''} onClick={() => setTab('analysis')}>
          지면 처리 작업 <span>{analyses.total}</span>
        </button>
      </div>
      {tab === 'assets' && (
        <>
          <div className="list-toolbar">
            <select
              aria-label="자료 종류 필터"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="all">모든 자료</option>
              {Object.entries(assetTypes).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <div className="heading-actions">
              <button className="btn button" onClick={analyze}>
                <WandSparkles size={16} />
                분석·템플릿 생성
              </button>
            </div>
          </div>
          {shown.length ? (
            <div className="assets-grid">
              {shown.map((a) => (
                <article className="asset-card" key={a.id}>
                  <div className="asset-preview">
                    {a.data.type === 'photo' ? (
                      <AssetImage id={a.id} alt={a.data.original_name} />
                    ) : (
                      <>
                        <FileText size={32} strokeWidth={1.3} />
                        <span>{a.data.original_name.split('.').at(-1)?.toUpperCase()}</span>
                      </>
                    )}
                  </div>
                  <div className="asset-info">
                    <h3 title={a.data.original_name}>{a.data.original_name}</h3>
                    <p>
                      {assetTypes[a.data.type]} · {bytes(a.data.size)}
                    </p>
                    <div>
                      <button
                        className="text-button"
                        onClick={() =>
                          void run(() =>
                            api.download(`/api/assets/${a.id}/download`, a.data.original_name),
                          )
                        }
                      >
                        <Download size={14} />
                        다운로드
                      </button>
                      <button
                        className="icon-button"
                        aria-label={`${a.data.original_name} 삭제`}
                        onClick={() => {
                          if (confirm('이 자료를 삭제할까요? 참조 중인 자료는 삭제할 수 없습니다.'))
                            void run(() => api.remove(a.id), '자료를 삭제했습니다.');
                        }}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <Empty title="아직 등록된 자료가 없습니다.">
              원본 IDML, 사진, 참고 PDF 또는 외부 폰트를 업로드하세요.
            </Empty>
          )}
          {assets.items.length < assets.total && (
            <button className="load-more" onClick={() => more('asset')}>
              자료 더 불러오기 ({assets.items.length}/{assets.total})
            </button>
          )}
        </>
      )}
      {tab === 'templates' && (
        <>
          <div className="list-toolbar">
            <p className="hint">
              원본의 관찰은 가이드로 보존하고, 템플릿은 필요한 경우에만 추가합니다.
            </p>
            <button className="btn button" onClick={newTemplate}>
              <Plus size={16} />
              분석·템플릿 생성
            </button>
          </div>
          <Field label="면 번호별 템플릿">
            <select value={pageFilter} onChange={(e) => setPageFilter(e.target.value)}>
              <option value="all">모든 면 · 호수 구분 없음</option>
              {pageGroups(templates.items).map(([page]) => (
                <option key={page} value={page}>
                  {page ? `${page}면` : '면 번호 확인 필요'}
                </option>
              ))}
            </select>
          </Field>
          {templates.items.length ? (
            <div className="template-grid">
              {templates.items
                .filter(
                  (t) => pageFilter === 'all' || String(t.data.printed_page || 0) === pageFilter,
                )
                .sort((a, b) => (a.data.printed_page || 1000) - (b.data.printed_page || 1000))
                .map((t) => (
                  <article className="template-card" key={t.id}>
                    <div className="template-icon">
                      <Layers3 size={27} />
                    </div>
                    <div>
                      <h3>{t.data.name}</h3>
                      <p>
                        내부 페이지 {t.data.page_index || 0} · 광고 자리{' '}
                        {Object.keys(t.data.ad_slots || {}).length}곳
                      </p>
                      <p>
                        {String(
                          (t.data.observations?.page_library as { source_name?: string })
                            ?.source_name || '직접 등록',
                        )}
                      </p>
                      <details open>
                        <summary>광고 설정</summary>
                        <AdSlotSwitches
                          template={t}
                          values={adDefaults(t)}
                          disabled={busy}
                          change={(key, enabled) =>
                            void run(
                              () =>
                                api.send(
                                  `/api/templates/${t.id}/ads`,
                                  {
                                    expected_version: t.version,
                                    enabled: { ...adDefaults(t), [key]: enabled },
                                  },
                                  'PUT',
                                ),
                              '광고 자리 사용 설정을 저장했습니다.',
                            )
                          }
                        />
                        {t.data.guide && (
                          <details>
                            <summary>분석 가이드</summary>
                            <p className="preserve-text">{t.data.guide}</p>
                          </details>
                        )}
                      </details>
                    </div>
                    <button
                      className="icon-button"
                      aria-label={`${t.data.name} 삭제`}
                      onClick={() => {
                        if (confirm('이 템플릿을 삭제할까요?'))
                          void run(() => api.remove(t.id), '템플릿을 삭제했습니다.');
                      }}
                    >
                      <Trash2 size={16} />
                    </button>
                  </article>
                ))}
            </div>
          ) : (
            <Empty
              title="편집 템플릿을 준비해주세요."
              action={
                <button className="btn button" onClick={newTemplate}>
                  <Plus size={15} />
                  분석·템플릿 생성
                </button>
              }
            >
              지면을 업로드하면 분석과 면별 템플릿 생성을 자동으로 시작합니다.
            </Empty>
          )}
          {templates.items.length < templates.total && (
            <button className="load-more" onClick={() => more('template')}>
              템플릿 더 불러오기
            </button>
          )}
        </>
      )}
      {tab === 'analysis' && (
        <>
          {analyses.items.length ? (
            <div className="analysis-list">
              {analyses.items.map((a) => {
                const extract = !!a.data.snapshot.extract_template;
                const prepared = !!a.data.snapshot.prepare_pages;
                const files = a.data.files || [];
                return (
                  <article className="analysis-card" key={a.id}>
                    <div className="section-heading">
                      <div>
                        <h3>
                          {prepared
                            ? '지면 분석·면별 템플릿 생성'
                            : extract
                              ? '이전 템플릿 추출 작업'
                              : '이전 원본 분석 작업'}
                        </h3>
                        <p>
                          {dateLabel(a.created_at)} · {a.id.slice(0, 8)}
                        </p>
                      </div>
                      <Badge
                        status={a.data.status}
                        label={
                          a.data.status === 'succeeded'
                            ? '완료'
                            : a.data.status === 'running'
                              ? '분석 중'
                              : undefined
                        }
                      />
                    </div>
                    {a.data.error && <div className="error-banner">{a.data.error}</div>}
                    {isActive(a.data.status) && (
                      <button
                        className="text-button"
                        onClick={() =>
                          void run(
                            () => api.send(`/api/resources/${a.id}/cancel`),
                            '취소를 요청했습니다.',
                          )
                        }
                      >
                        작업 취소
                      </button>
                    )}
                    {prepared && a.data.status === 'succeeded' && (
                      <p className="hint">
                        면별 분석과 템플릿 등록을 완료했습니다. 템플릿 탭에서 확인하세요.
                      </p>
                    )}
                    <DownloadFiles files={files} run={run} />
                    <div className="heading-actions">
                      {files
                        .filter((f) => f.name.startsWith('structure-'))
                        .map((f) => (
                          <button
                            className="btn button small"
                            key={f.name}
                            onClick={() =>
                              setJson({
                                title: '기사 연결·클리핑·구분선 관찰',
                                path: f.download_url,
                              })
                            }
                          >
                            구조 관찰 보기
                          </button>
                        ))}
                      {extract && a.data.status === 'succeeded' && (
                        <button
                          className="btn button primary small"
                          onClick={() => importTemplate(a)}
                        >
                          추출 결과를 템플릿으로 등록
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <Empty title="분석·추출 작업이 없습니다.">
              지면을 업로드하면 분석과 면별 템플릿 생성을 함께 시작합니다.
            </Empty>
          )}
          {analyses.items.length < analyses.total && (
            <button className="load-more" onClick={() => more('analysis')}>
              작업 더 불러오기
            </button>
          )}
        </>
      )}
      {json && <JsonViewer {...json} close={() => setJson(null)} />}
    </>
  );
}
