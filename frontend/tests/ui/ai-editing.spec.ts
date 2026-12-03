import { expect, test, type Page } from '@playwright/test';
import { jobId, mockWorkspace, projectId } from './fixtures';

async function mockAiEditing(page: Page, status = 'succeeded') {
  await mockWorkspace(page);
  const revisionRequests: Record<string, unknown>[] = [];
  const acceptRequests: Record<string, unknown>[] = [];
  const renderedFiles: string[] = [];
  const job = {
    id: jobId,
    kind: 'edit-job',
    project_id: projectId,
    version: 1,
    created_at: '2026-12-03T00:00:00Z',
    updated_at: '2026-12-03T00:00:00Z',
    data: {
      status,
      accepted_attempt: null as number | null,
      snapshot: {
        request: { issue: 129, printed_page: 1, section: '종합', publication_date: '2026-12-03' },
        articles: [],
      },
      attempts: [1, 2, 3, 4].map((number) => ({
        number,
        status: number === 4 ? 'failed' : 'succeeded',
        error: number === 4 ? '합성 AI 수정 오류' : null,
        files:
          number === 4
            ? []
            : ['png', 'pdf'].map((extension) => ({
                name: `layout.${extension}`,
                download_url: `/renders/ui/revision-${number}.${extension}`,
                size: 100,
              })),
        qa: {
          source_text_preserved: true,
          required_review_keys: ['flow'],
          overset_stories: [],
          missing_font_families: [],
          preflight: { errors: 0, warnings: 0, issues: [] },
        },
        review: {
          pdf_visually_reviewed: true,
          notes: '합성 PDF 검수',
          items: [{ key: 'flow', verdict: 'pass', evidence: '합성 PDF 기사 흐름 확인' }],
        },
      })),
    },
  };
  page.on('request', (request) => {
    if (request.url().includes('/renders/ui/')) renderedFiles.push(request.url());
  });
  await page.route(new RegExp(`/api/edit-jobs/${jobId}(?:/|$)`), async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/revisions')) revisionRequests.push(route.request().postDataJSON());
    if (path.endsWith('/accept')) {
      const body = route.request().postDataJSON();
      acceptRequests.push(body);
      job.data.status = 'accepted';
      job.data.accepted_attempt = body.attempt;
    }
    await route.fulfill({ json: job });
  });
  return { revisionRequests, acceptRequests, renderedFiles };
}

for (const width of [1440, 390]) {
  test(`${width}: AI edits use the latest successful result for preview, revision and acceptance`, async ({
    page,
  }, info) => {
    const { revisionRequests, acceptRequests, renderedFiles } = await mockAiEditing(page);
    await page.setViewportSize({ width, height: 1000 });
    await page.goto(`/#/jobs/${jobId}`);
    await expect(page.getByRole('img', { name: '129호_1면 AI 수정 결과' })).toBeVisible();
    expect(renderedFiles.some((url) => url.endsWith('/revision-3.png'))).toBe(true);
    await expect(page.getByRole('combobox', { name: '검토할 시도' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '나란히 비교' })).toHaveCount(0);
    await expect(page.getByRole('combobox', { name: '수정 기준' })).toHaveCount(0);
    await expect(page.getByText(/수정 기준.*빠른 지시/)).toHaveCount(0);
    await expect(page.getByText('1 / 1 페이지', { exact: true })).toHaveCount(0);

    const zoom = page.getByRole('group', { name: '미리보기 배율' });
    await zoom.getByRole('button', { name: '확대', exact: true }).click();
    await zoom.getByRole('button', { name: '확대', exact: true }).click();
    await expect(zoom).toContainText('105%');
    const gaps = await zoom.evaluate((group) => {
      const [minus, value, plus] = [...group.children].map((child) =>
        child.getBoundingClientRect(),
      );
      return [value.left - minus.right, plus.left - value.right];
    });
    expect(gaps[0]).toBeCloseTo(8, 0);
    expect(gaps[1]).toBeCloseTo(8, 0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({ path: info.outputPath(`ai-editing-${width}.png`), fullPage: true });

    await page
      .getByRole('textbox', { name: '수정 지시', exact: true })
      .fill('제목 크기를 조정해주세요.');
    await page.getByRole('button', { name: '수정하기', exact: true }).click();
    await expect.poll(() => revisionRequests.length).toBe(1);
    expect(revisionRequests[0]).toMatchObject({
      base_attempt: 3,
      request: '제목 크기를 조정해주세요.',
    });

    await page.getByRole('button', { name: '편집본 채택', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: '편집본 채택', exact: true }).click();
    await expect.poll(() => acceptRequests.length).toBe(1);
    expect(acceptRequests[0]).toMatchObject({ attempt: 3 });
    await expect(page.getByRole('heading', { name: '최종 채택본' })).toBeVisible();
  });

  test(`${width}: page exception inputs align at the same height`, async ({ page }) => {
    await mockWorkspace(page);
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('/#/policy');
    await page.getByRole('button', { name: '예외 추가', exact: true }).click();
    const number = page.getByRole('spinbutton', { name: '실제 면 번호', exact: true });
    const exception = page.getByRole('textbox', { name: '승인한 예외', exact: true });
    await expect(number).toBeVisible();
    await expect(exception).toBeVisible();
    const numberBounds = await number.boundingBox();
    const exceptionBounds = await exception.boundingBox();
    expect(numberBounds).not.toBeNull();
    expect(exceptionBounds).not.toBeNull();
    expect(numberBounds!.y).toBeCloseTo(exceptionBounds!.y, 0);
    expect(numberBounds!.height).toBeCloseTo(exceptionBounds!.height, 0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  });
}

test('the existing progress label is enlarged only in the editing header', async ({ page }) => {
  await mockAiEditing(page, 'running');
  await page.goto(`/#/jobs/${jobId}`);
  const progress = page.locator('.screen08 .heading-actions > .badge');
  await expect(progress).toHaveText('진행');
  const dimensions = await progress.evaluate((element) => ({
    height: element.getBoundingClientRect().height,
    fontSize: Number.parseFloat(getComputedStyle(element).fontSize),
  }));
  expect(dimensions.height).toBeGreaterThanOrEqual(44);
  expect(dimensions.fontSize).toBeGreaterThanOrEqual(15);
  await expect(page.getByRole('button', { name: '작업 취소', exact: true })).toBeVisible();
});

test('new pages do not expose AI repetition controls', async ({ page }) => {
  await mockWorkspace(page);
  await page.goto('/#/desk');
  await expect(page.getByRole('heading', { name: '지면 편집 작업', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '새 지면 만들기', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog
    .getByRole('combobox', { name: '편집 템플릿', exact: true })
    .selectOption('44444444444444444444444444444444');
  await dialog.getByLabel('호수', { exact: true }).fill('129');
  await dialog.getByLabel('실제 면 번호', { exact: true }).fill('1');
  await dialog.getByLabel('면명', { exact: true }).fill('종합');
  await dialog.getByLabel('발행일', { exact: true }).fill('2026-12-03');
  await dialog.getByRole('button', { name: '다음', exact: true }).click();
  await dialog.getByRole('checkbox', { name: /지역의 내일을 여는 청년들/ }).check();
  await dialog.getByRole('button', { name: '사진 없이 편집', exact: true }).click();
  await dialog.getByRole('textbox', { name: /사진 생략 이유/ }).fill('합성 자료의 사진 미사용');
  await dialog.getByRole('button', { name: '다음', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: '광고 사용 여부' })).toBeVisible();
  await expect(dialog.getByRole('checkbox', { name: /AI.*반복/ })).toHaveCount(0);
  await expect(dialog.getByRole('combobox', { name: '최대 편집 시도', exact: true })).toHaveCount(
    0,
  );
});
