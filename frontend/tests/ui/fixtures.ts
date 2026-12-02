import type { Page } from '@playwright/test';

export const projectId = '11111111111111111111111111111111';
export const jobId = '55555555555555555555555555555551';
const timestamp = '2026-12-04T00:00:00Z';
function resource(id: string, kind: string, data: Record<string, unknown>) {
  return {
    id,
    kind,
    project_id: projectId,
    version: 1,
    created_at: timestamp,
    updated_at: timestamp,
    data,
  };
}
const articles = [
  '지역의 내일을 여는 청년들',
  '함께 만드는 마을의 변화',
  '우리 동네 한 주 소식',
].map((title, index) =>
  resource(`2222222222222222222222222222222${index}`, 'article', {
    title,
    subtitle: '',
    reporter: '편집부',
    body: '지역의 변화는 작은 참여에서 시작됩니다. 주민과 청년이 함께 마을의 내일을 이야기했습니다. '.repeat(
      20,
    ),
    importance: index === 0 ? 'lead' : 'normal',
    photos: [],
    instructions: '',
  }),
);
const assets = ['source', 'reference', 'font'].map((type, index) =>
  resource(`3333333333333333333333333333333${index}`, 'asset', {
    type,
    original_name: ['129_01.idml', '129_참고.pdf', '공통폰트.zip'][index],
    size: 2_700_000,
    entry: 'synthetic',
    package: false,
  }),
);
const template = resource('44444444444444444444444444444444', 'template', {
  name: '1면 템플릿',
  source_asset_id: assets[0].id,
  printed_page: 1,
  page_index: 0,
  ad_slots: { '광고 1': { x: 24, y: 700, width: 564, height: 68 } },
  ad_defaults: { '광고 1': true },
  observations: { source_analysis: { width_pt: 612, height_pt: 792 } },
});
const review = {
  expected_version: 1,
  pdf_visually_reviewed: true,
  notes: '합성 자료 검수',
  items: [{ key: 'flow', verdict: 'pass', evidence: '합성 기사 흐름 확인' }],
};
const files = [
  { name: 'layout.png', download_url: '/renders/ui/layout.png', size: 100 },
  { name: 'layout.pdf', download_url: '/renders/ui/layout.pdf', size: 100 },
];
const qa = {
  required_review_keys: ['flow'],
  source_text_preserved: true,
  overset_stories: [],
  missing_font_families: [],
  preflight: { warnings: 0, issues: [] },
};
const jobs = ['succeeded', 'awaiting_plan', 'accepted'].map((status, index) =>
  resource(`5555555555555555555555555555555${index + 1}`, 'edit-job', {
    status,
    snapshot: {
      request: {
        issue: 129,
        printed_page: index + 1,
        section: '종합',
        publication_date: '2026-12-04',
        photos: [],
        ads: {},
      },
      articles,
      template,
      policy: { rules: [], page_exceptions: {} },
      fonts: [],
    },
    attempts:
      status === 'awaiting_plan'
        ? []
        : [{ number: 1, status: 'succeeded', files, qa, review, plan: {} }],
    questions: [],
    revision_requests: [],
    accepted_attempt: status === 'accepted' ? 1 : null,
    final: status === 'accepted' ? { download_url: '/renders/ui/final.zip' } : null,
  }),
);
const paper =
  '<svg xmlns="http://www.w3.org/2000/svg" width="612" height="792"><rect width="612" height="792" fill="white"/><text x="40" y="60" font-size="24" fill="#333d4b">Synthetic review page</text><path d="M40 90h532M40 130h532M40 170h532M40 210h532" stroke="#8b95a1"/></svg>';

export async function mockWorkspace(
  page: Page,
  options: { empty?: boolean; offline?: boolean; nas?: boolean; noProject?: boolean } = {},
) {
  let nasProject: string | null = null;
  const localTemplate = structuredClone(template);
  const collections: Record<string, unknown[]> = {
    article: articles,
    asset: assets,
    template: [localTemplate],
    'edit-job': jobs,
    analysis: [],
  };
  const collection = (items: unknown[]) => ({ items, total: items.length, limit: 100, offset: 0 });
  await page.route('**/renders/ui/**', (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: paper }),
  );
  await page.route('**://*/api/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (options.offline) return route.fulfill({ status: 503, json: { detail: '합성 연결 오류' } });
    let result: unknown;
    if (path === '/api/capabilities')
      result = {
        model: { configured: true, adapter: 'synthetic' },
        cli_available: true,
        renderer_available: true,
        pdf_preview_available: true,
        max_upload_bytes: 2147483648,
        okinews_nas_configured: !!options.nas,
      };
    else if (path === '/api/projects')
      result = collection(
        options.noProject && !nasProject
          ? []
          : [resource(nasProject || projectId, 'project', { name: '신문 프로젝트' })],
      );
    else if (path === '/api/nas/session') {
      if (route.request().method() === 'POST') nasProject = '66666666666666666666666666666666';
      if (route.request().method() === 'DELETE') nasProject = null;
      result = { project_id: nasProject };
    } else if (path.endsWith('/resources'))
      result = collection(
        options.empty ? [] : collections[url.searchParams.get('kind') || ''] || [],
      );
    else if (path.endsWith('/policy'))
      result = {
        id: 'policy',
        version: 1,
        data: { text: '', rules: [], page_exceptions: {}, origin: 'user_authored_file' },
      };
    else if (path.startsWith('/api/edit-jobs/')) result = jobs.find((job) => path.endsWith(job.id));
    else if (path.endsWith('/ads') && route.request().method() === 'PUT') {
      localTemplate.data.ad_defaults = route.request().postDataJSON().enabled;
      localTemplate.version++;
      result = localTemplate;
    } else if (path.startsWith('/api/templates/')) result = localTemplate;
    else if (path === '/api/shared-sources') result = [];
    else if (path === '/api/model-connection')
      result = {
        version: 1,
        configured: false,
        provider: null,
        providers: ['openai', 'anthropic'].map((id) => ({
          id,
          has_key: false,
          model: id === 'openai' ? 'gpt-5' : 'claude-sonnet-4',
          reasoning_effort: 'auto',
          reasoning_options: ['auto'],
        })),
      };
    else return route.fulfill({ status: 404, json: { detail: `No synthetic route: ${path}` } });
    return route.fulfill({ json: result });
  });
}
