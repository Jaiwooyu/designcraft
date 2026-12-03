import { useEffect, useState, type FormEvent } from 'react';
import { Image, FileText, CheckCircle2 } from 'lucide-react';
import { canonical } from '@/lib/api/client';
import {
  type Article,
  type Analysis,
  type Asset,
  type Job,
  type Template,
} from '@/types/editorial';
import { AssetImage } from '@/components/ui/AssetImage';
import { Field } from '@/components/ui/Field';
import { FormError } from '@/components/ui/FormError';
import { Modal } from '@/components/ui/Modal';
import { useApi } from '@/hooks/useApi';
import { AdSlotSwitches } from '@/components/library/AdSlotSwitches';
import { adDefaults, pageGroups } from '@/components/library/AdSlotSwitches';
import { defaultTemplates, type DefaultSource } from '@/lib/editorial/defaultTemplates';
import { type Common, type Decision } from '@/types/forms';

export function EditWizard({
  project,
  articles,
  templates,
  close,
  run,
  busy,
  saved,
}: Common & {
  project: string;
  articles: Article[];
  templates: Template[];
  saved: (job: Job) => void;
}) {
  const api = useApi();
  const [step, setStep] = useState(0);
  const [templateId, setTemplate] = useState('');
  const [identity, setIdentity] = useState({
    issue: '',
    printed_page: '',
    section: '',
    publication_date: '',
  });
  const [instructions, setInstructions] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [ads, setAds] = useState<Record<string, string>>({});
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  const [shared, setShared] = useState<DefaultSource[]>([]);
  const [createdTemplate, setCreatedTemplate] = useState<Template | null>(null);
  const [preparingTemplate, setPreparingTemplate] = useState(false);
  useEffect(() => {
    let active = true;
    void api
      .get<DefaultSource[]>('/api/shared-sources')
      .then((items) => {
        if (active) setShared(items);
      })
      .catch(() => {
        if (active) setShared([]);
      });
    return () => {
      active = false;
    };
  }, [api]);
  const template =
    templates.find((t) => t.id === templateId) ||
    (createdTemplate?.id === templateId ? createdTemplate : undefined);
  useEffect(() => {
    if (!template) return;
    setAds(
      Object.fromEntries(
        Object.entries(adDefaults(template)).map(([key, value]) => [key, value ? 'yes' : 'no']),
      ),
    );
    if (template.data.printed_page)
      setIdentity((value) => ({ ...value, printed_page: String(template.data.printed_page) }));
  }, [templateId, template?.version]);
  const defaults = defaultTemplates(shared);
  async function selectDefault(id: string, index: number) {
    setPreparingTemplate(true);
    setError('');
    try {
      await run(async () => {
        const source = await api.send<Asset>(`/api/projects/${project}/shared-sources/${id}`);
        const initial = await api.send<Analysis>(`/api/projects/${project}/page-preparations`, {
          source_asset_id: source.id,
        });
        let analysis = initial;
        for (
          let i = 0;
          i < 630 && ['queued', 'running', 'cancelling'].includes(analysis.data.status);
          i++
        ) {
          await new Promise((resolve) => setTimeout(resolve, 500));
          analysis = await api.get<Analysis>(`/api/resources/${initial.id}`);
        }
        if (analysis.data.status !== 'succeeded')
          throw new Error(analysis.data.error || '기본 템플릿을 준비하지 못했습니다.');
        const prepared = analysis.data.result?.templates as
          { template_id: string; source_page_index: number }[] | undefined;
        const match = prepared?.find((t) => t.source_page_index === index);
        if (!match) throw new Error('해당 면의 템플릿을 찾지 못했습니다.');
        const result = await api.get<Template>(`/api/templates/${match.template_id}`);
        setCreatedTemplate(result);
        setTemplate(result.id);
      }, '기본 템플릿을 준비했습니다.');
    } finally {
      setPreparingTemplate(false);
    }
  }
  const chosen = articles.filter((a) => selected.includes(a.id));
  function valid(index: number) {
    if (
      index === 0 &&
      (preparingTemplate ||
        !template ||
        Object.values(identity).some((v) => !v.trim()) ||
        Number(identity.issue) < 1 ||
        Number(identity.printed_page) < 1)
    )
      return '템플릿과 지면 정보를 모두 입력해주세요.';
    if (
      index === 0 &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(identity.publication_date) ||
        !Number.isFinite(Date.parse(identity.publication_date)) ||
        new Date(identity.publication_date).toISOString().slice(0, 10) !==
          identity.publication_date)
    )
      return '발행일을 YYYY-MM-DD 형식의 올바른 날짜로 입력해주세요.';
    if (
      index === 1 &&
      (!chosen.length ||
        chosen.some((a) => {
          const d = decisions[a.id];
          return (
            !d?.decision ||
            (d.decision === 'use' && !d.ids.length) ||
            (d.decision === 'omit' && !d.reason.trim())
          );
        }))
    )
      return '기사를 선택하고 기사마다 사진 사용 여부를 확인해주세요. 사진을 생략하면 이유를 적어주세요.';
    if (
      index === 2 &&
      (!confirmed || Object.keys(template?.data.ad_slots || {}).some((key) => !ads[key]))
    )
      return '모든 광고 자리의 사용 여부와 광고 검토 확인이 필요합니다.';
    return '';
  }
  function next() {
    const message = valid(step);
    setError(message);
    if (!message) setStep((s) => s + 1);
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    for (let i = 0; i < 3; i++) {
      const message = valid(i);
      if (message) {
        setError(message);
        setStep(i);
        return;
      }
    }
    void run(async () => {
      const job = await api.send<Job>(`/api/projects/${project}/edit-jobs`, {
        template_id: templateId,
        article_ids: selected,
        ...identity,
        issue: Number(identity.issue),
        printed_page: Number(identity.printed_page),
        instructions,
        ads_reviewed: confirmed,
        ads: Object.fromEntries(Object.entries(ads).map(([k, v]) => [k, v === 'yes'])),
        photos: chosen.map((a) => ({
          article_id: a.id,
          decision: decisions[a.id].decision,
          asset_ids: decisions[a.id].ids,
          reason: decisions[a.id].reason,
        })),
        font_asset_ids: null,
        auto_review: true,
        max_auto_attempts: 3,
      });
      saved(job);
      close();
    }, '편집 작업을 만들었습니다.');
  }
  const changeDecision = (id: string, value: Partial<Decision>) =>
    setDecisions((prev) => ({
      ...prev,
      [id]: { ...(prev[id] || { decision: '', ids: [], reason: '' }), ...value },
    }));
  return (
    <Modal
      title="새 지면 만들기"
      className="modal-wizard"
      close={close}
      wide
      dirty={!!templateId || selected.length > 0}
    >
      <form onSubmit={submit}>
        {step === 0 && (
          <>
            <Field label="편집 템플릿">
              <select
                required
                disabled={busy || preparingTemplate}
                value={templateId}
                onChange={(e) => {
                  const value = e.target.value;
                  setTemplate(value.startsWith('default:') ? '' : value);
                  setAds({});
                  setConfirmed(false);
                  if (value.startsWith('default:')) {
                    const [, id, index] = value.split(':');
                    void selectDefault(id, Number(index));
                  }
                }}
              >
                <option value="">템플릿 선택</option>
                {defaults.length > 0 && (
                  <optgroup label="공용 기본 지면">
                    {defaults.map((item) => (
                      <option
                        key={`${item.id}:${item.index}`}
                        value={`default:${item.id}:${item.index}:${item.page}`}
                      >
                        {item.label}
                      </option>
                    ))}
                  </optgroup>
                )}
                {createdTemplate && !templates.some((t) => t.id === createdTemplate.id) && (
                  <option value={createdTemplate.id}>{createdTemplate.data.name}</option>
                )}
                {pageGroups(templates).map(([page, items]) => (
                  <optgroup key={page} label={page ? `${page}면` : '면 번호 확인 필요 / 직접 등록'}>
                    {items.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.data.name} /{' '}
                        {String(
                          (t.data.observations?.page_library as { source_name?: string })
                            ?.source_name || '직접 등록',
                        )}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </Field>

            {!templates.length && !defaults.length && (
              <div className="info-box">
                자료 / 템플릿에서 편집 시작용 템플릿을 먼저 등록해주세요.
              </div>
            )}
            <div className="form-grid">
              {Object.entries({
                issue: '호수',
                printed_page: '실제 면 번호',
                section: '면명',
                publication_date: '발행일',
              }).map(([key, name]) => (
                <Field key={key} label={name}>
                  <input
                    required
                    type={['issue', 'printed_page'].includes(key) ? 'number' : 'text'}
                    placeholder={key === 'publication_date' ? 'YYYY-MM-DD' : undefined}
                    pattern={key === 'publication_date' ? '[0-9]{4}-[0-9]{2}-[0-9]{2}' : undefined}
                    min={1}
                    max={key === 'issue' ? 999999 : key === 'printed_page' ? 999 : undefined}
                    maxLength={256}
                    value={identity[key as keyof typeof identity]}
                    onChange={(e) => setIdentity((prev) => ({ ...prev, [key]: e.target.value }))}
                  />
                </Field>
              ))}
            </div>
            <Field label="이번 작업의 편집 지시">
              <textarea
                rows={3}
                maxLength={4096}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
              />
            </Field>
          </>
        )}
        {step === 1 && (
          <>
            <div className="article-checklist">
              {articles.map((article) => {
                const checked = selected.includes(article.id);
                const decision = decisions[article.id];
                return (
                  <div key={article.id} className={`article-choice ${checked ? 'selected' : ''}`}>
                    <label className="article-choice-title">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setSelected((prev) =>
                            e.target.checked
                              ? [...prev, article.id]
                              : prev.filter((id) => id !== article.id),
                          )
                        }
                      />
                      <span>
                        {article.data.title}
                        <small>
                          {article.data.body.length.toLocaleString()}자 / 사진{' '}
                          {article.data.photos?.length || 0}장
                        </small>
                      </span>
                    </label>
                    {checked && (
                      <div className="photo-decision">
                        <div className="choice-buttons">
                          <button
                            type="button"
                            className={decision?.decision === 'use' ? 'chosen' : ''}
                            disabled={!article.data.photos?.length}
                            onClick={() =>
                              changeDecision(article.id, { decision: 'use', reason: '' })
                            }
                          >
                            <Image size={16} />
                            사진 사용
                          </button>
                          <button
                            type="button"
                            className={decision?.decision === 'omit' ? 'chosen' : ''}
                            onClick={() =>
                              changeDecision(article.id, { decision: 'omit', ids: [] })
                            }
                          >
                            <FileText size={16} />
                            사진 없이 편집
                          </button>
                        </div>
                        {decision?.decision === 'omit' && (
                          <input
                            required
                            aria-label={`${article.data.title} 사진 생략 이유`}
                            placeholder="사진을 사용하지 않는 이유"
                            maxLength={4096}
                            value={decision.reason}
                            onChange={(e) => changeDecision(article.id, { reason: e.target.value })}
                          />
                        )}
                        {decision?.decision === 'use' && (
                          <div className="photo-checks">
                            {article.data.photos?.map((photo) => {
                              const id = canonical(photo.asset_id);
                              return (
                                <label key={id}>
                                  <AssetImage id={id} />
                                  <span>
                                    <input
                                      type="checkbox"
                                      checked={decision.ids.includes(id)}
                                      onChange={(e) =>
                                        changeDecision(article.id, {
                                          ids: e.target.checked
                                            ? [...decision.ids, id]
                                            : decision.ids.filter((p) => p !== id),
                                        })
                                      }
                                    />
                                    {photo.caption || '캡션 없음'}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {!articles.length && (
              <div className="info-box">원고 보관함에서 기사를 먼저 등록해주세요.</div>
            )}
          </>
        )}
        {step === 2 && (
          <>
            <div className="summary-strip">
              <CheckCircle2 size={23} />
              <div>
                <strong>
                  {identity.issue}호 / {identity.printed_page}면 / {identity.section}
                </strong>
                <span>
                  {chosen.length}개 기사 /{' '}
                  {chosen.reduce((n, a) => n + (decisions[a.id]?.ids.length || 0), 0)}장 사진 /{' '}
                  {template?.data.name}
                </span>
              </div>
            </div>
            <h3 className="section-label">광고 사용 여부</h3>
            {template && (
              <AdSlotSwitches
                template={template}
                values={Object.fromEntries(
                  Object.keys(template.data.ad_slots || {}).map((key) => [key, ads[key] === 'yes']),
                )}
                disabled={busy}
                change={(key, enabled) =>
                  setAds((value) => ({ ...value, [key]: enabled ? 'yes' : 'no' }))
                }
              />
            )}
          </>
        )}
        <FormError message={error} />
        <div className="modal-actions">
          <button
            type="button"
            className="btn button"
            disabled={busy}
            onClick={() => (step ? (setStep((s) => s - 1), setError('')) : close())}
          >
            {step ? '이전' : '취소'}
          </button>
          {step < 2 ? (
            <button type="button" className="btn button primary" onClick={next}>
              다음
            </button>
          ) : (
            <button className="btn button primary" disabled={busy}>
              편집 작업 만들기
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}
