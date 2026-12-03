import { expect, test, type Page } from '@playwright/test';
import { jobId, jobs, mockWorkspace } from './fixtures';

const errors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => {
  const messages: string[] = [];
  errors.set(page, messages);
  page.on('pageerror', (error) => messages.push(error.message));
});
test.afterEach(({ page }) => expect(errors.get(page)).toEqual([]));

async function noOverflow(page: Page) {
  const result = await page.evaluate(() => ({
    width: innerWidth,
    overflow: document.documentElement.scrollWidth > innerWidth,
    elements: [...document.querySelectorAll('body *')]
      .filter((node) => {
        const bounds = node.getBoundingClientRect();
        return bounds.width > 0 && bounds.right > innerWidth + 1;
      })
      .slice(0, 8)
      .map((node) => ({
        tag: node.tagName,
        class: node.className,
        width: node.getBoundingClientRect().width,
      })),
  }));
  expect(result.overflow, JSON.stringify(result)).toBe(false);
}

test('theme follows the system until chosen and persists through navigation and reload', async ({
  page,
}) => {
  await mockWorkspace(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '지면 편집실' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: '라이트 모드로 전환' }).click();
  await page.emulateMedia({ colorScheme: 'light' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('link', { name: '원고 보관함' }).click();
  await expect(page.getByRole('heading', { name: '원고 보관함', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('button', { name: '다크 모드로 전환' }).click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

for (const theme of ['light', 'dark'] as const) {
  test(`${theme}: all workspace screens and responsive layouts`, async ({ page }, info) => {
    await mockWorkspace(page);
    await page.emulateMedia({ colorScheme: theme });
    const routes = [
      ['desk', '지면 편집실'],
      ['articles', '원고 보관함'],
      ['library', '자료'],
      ['policy', '편집 규칙'],
      [`jobs/${jobId}`, '129호'],
    ];
    for (const width of [1440, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 1000 });
      for (const [route, heading] of routes) {
        await page.goto(`/#/${route}`);
        await expect(page.locator('h1')).toContainText(heading);
        await noOverflow(page);
        if (width === 1440 || width === 390)
          await page.screenshot({
            path: info.outputPath(`${route.replaceAll('/', '-')}-${width}.png`),
            fullPage: true,
            animations: 'disabled',
          });
      }
    }
  });

  test(`${theme}: library assets, forms and mobile navigation stay usable`, async ({
    page,
  }, info) => {
    await mockWorkspace(page);
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('/#/library');
    await page.screenshot({
      path: info.outputPath('library-assets.png'),
      fullPage: true,
      animations: 'disabled',
    });
    await page.goto('/#/articles');
    await page.getByRole('button', { name: '새 원고 등록' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByLabel('제목', { exact: true }).fill('입력 내용 보존 확인');
    await expect(page.getByLabel('제목', { exact: true })).toHaveValue('입력 내용 보존 확인');
    await page.screenshot({
      path: info.outputPath('article-editor.png'),
      fullPage: true,
      animations: 'disabled',
    });
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: '닫기', exact: true }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: '메뉴 열기', exact: true }).click();
    await expect(page.getByRole('button', { name: '메뉴 열기', exact: true })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await page.getByRole('link', { name: '편집 규칙', exact: true }).click();
    await expect(page.locator('h1')).toHaveText('편집 규칙');
    await expect(page.getByRole('button', { name: '메뉴 열기', exact: true })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    await page.getByRole('button', { name: '예외 추가' }).click();
    await expect(page.getByLabel('실제 면 번호')).toBeVisible();
    await noOverflow(page);
  });
}

test('unsaved review edits guard final acceptance and closing the dialog', async ({ page }) => {
  await mockWorkspace(page);
  await page.goto(`/#/jobs/${jobId}`);
  const accept = page.getByRole('button', { name: '편집본 채택', exact: true });
  await expect(accept).toBeEnabled();
  await accept.click();
  const dialog = page.getByRole('dialog');
  const notes = dialog.getByRole('textbox', { name: '검수 메모', exact: true });
  await notes.fill('저장 전 검수 내용');
  await expect(dialog.getByRole('button', { name: '편집본 채택', exact: true })).toBeDisabled();
  await expect(dialog.getByRole('button', { name: '검수 기록 저장' })).toBeEnabled();
  page.once('dialog', (confirmation) => confirmation.dismiss());
  await dialog.getByRole('button', { name: '닫기', exact: true }).click();
  await expect(dialog).toBeVisible();
  await expect(notes).toHaveValue('저장 전 검수 내용');
});

test('empty and disconnected states render in both themes', async ({ page }, info) => {
  await mockWorkspace(page, { empty: true });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '아직 편집 작업이 없습니다.' })).toBeVisible();
  await page.getByRole('button', { name: '다크 모드로 전환' }).click();
  await page.screenshot({
    path: info.outputPath('empty-dark.png'),
    fullPage: true,
    animations: 'disabled',
  });
  await page.unroute('**://*/api/**');
  await mockWorkspace(page, { offline: true });
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('합성 연결 오류');
  await page.getByRole('button', { name: '모델 연결 설정' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('registration dialogs and page creation preserve the selected articles and ads', async ({
  page,
}, info) => {
  await mockWorkspace(page);
  const createRequests: Record<string, unknown>[] = [];
  await page.route('**/api/projects/*/edit-jobs', (route) => {
    createRequests.push(route.request().postDataJSON());
    return route.fulfill({ status: 201, json: jobs[0] });
  });
  await page.goto('/#/library');
  await expect(page.getByRole('heading', { name: '자료', exact: true })).toBeVisible();
  for (const action of ['공통 폰트 등록', 'IDML / 패키지 ZIP 등록']) {
    await page.getByRole('button', { name: action, exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await noOverflow(page);
    await page.getByRole('button', { name: '닫기', exact: true }).click();
  }
  await page.goto('/#/desk');
  await page.getByRole('button', { name: '기사 ZIP 가져오기', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: '닫기', exact: true }).click();
  await page.getByRole('button', { name: '새 지면 만들기', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('heading', { name: '새 지면 만들기', exact: true })).toBeVisible();
  await page
    .getByRole('combobox', { name: '편집 템플릿', exact: true })
    .selectOption('44444444444444444444444444444444');
  await page.getByLabel('호수', { exact: true }).fill('129');
  await page.getByLabel('실제 면 번호', { exact: true }).fill('1');
  await page.getByLabel('면명', { exact: true }).fill('종합');
  await page.getByLabel('발행일', { exact: true }).fill('2026-12-04');
  await page.screenshot({
    path: info.outputPath('wizard-desktop.png'),
    fullPage: false,
    animations: 'disabled',
  });
  await page.getByRole('button', { name: '다음', exact: true }).click();
  await page.getByRole('checkbox', { name: /지역의 내일을 여는 청년들/ }).check();
  await page.getByRole('button', { name: '사진 없이 편집', exact: true }).click();
  await page.getByRole('textbox', { name: /사진 생략 이유/ }).fill('합성 자료의 사진 미사용');
  await page.getByRole('button', { name: '다음', exact: true }).click();
  await expect(
    page.getByRole('checkbox', { name: '원본과 광고 자리를 직접 확인했습니다.' }),
  ).toHaveCount(0);
  expect(createRequests).toHaveLength(0);
  await page.getByRole('switch', { name: '광고 1 사용', exact: true }).uncheck();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: info.outputPath('wizard-mobile.png'),
    fullPage: false,
    animations: 'disabled',
  });
  await noOverflow(page);
  await page.getByRole('button', { name: '편집 작업 만들기', exact: true }).click();
  await expect.poll(() => createRequests.length).toBe(1);
  expect(createRequests[0]).toMatchObject({
    template_id: '44444444444444444444444444444444',
    issue: 129,
    printed_page: 1,
    section: '종합',
    publication_date: '2026-12-04',
    article_ids: ['22222222222222222222222222222220'],
    ads_reviewed: true,
    ads: { '광고 1': false },
    photos: [
      {
        article_id: '22222222222222222222222222222220',
        decision: 'omit',
        asset_ids: [],
        reason: '합성 자료의 사진 미사용',
      },
    ],
  });
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`#/jobs/${jobId}$`));
});
