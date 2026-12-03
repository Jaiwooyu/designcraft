import { expect, test } from '@playwright/test';
import { mockWorkspace, projectId } from './fixtures';

for (const width of [1440, 390]) {
  test(`${width}: NAS login keeps the project and article imports run in the library`, async ({
    page,
  }, info) => {
    await mockWorkspace(page, { nas: true });
    let syncRequests = 0;
    await page.route('**/api/projects/*/imports/nas/articles', (route) => {
      syncRequests++;
      return route.fulfill({ json: { issues: [] } });
    });
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('/#/articles');
    await expect(page.getByRole('heading', { name: '원고 보관함', exact: true })).toBeVisible();
    await expect(page.locator('summary').filter({ hasText: 'NAS 자동 연동' })).toHaveCount(0);
    await page.getByRole('button', { name: '프로필', exact: true }).click();
    await expect(page).toHaveURL(/#\/profile$/);
    await expect(page.getByRole('heading', { name: '프로필', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'NAS 연결', exact: true })).toBeVisible();
    await page.getByLabel('NAS 아이디', { exact: true }).fill('synthetic-user');
    await page.getByLabel('NAS 비밀번호', { exact: true }).fill('synthetic-password');
    await page.getByRole('button', { name: 'NAS 연결', exact: true }).click();
    await expect(page.getByRole('button', { name: 'NAS 연결 끊기', exact: true })).toBeVisible();
    await expect(page).toHaveURL(/#\/profile$/);
    await expect
      .poll(() => page.evaluate(() => sessionStorage.getItem('designcraft-project')))
      .toBe(projectId);
    await expect(page.getByRole('button', { name: 'NAS에서 불러오기', exact: true })).toHaveCount(
      0,
    );
    if (width === 390) await page.getByRole('button', { name: '메뉴 열기', exact: true }).click();
    await page.getByRole('link', { name: '원고 보관함', exact: true }).click();
    await expect(page.getByRole('button', { name: 'NAS에서 불러오기', exact: true })).toBeEnabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({ path: info.outputPath(`profile-${width}.png`), fullPage: true });
    await page.getByRole('button', { name: 'NAS에서 불러오기', exact: true }).click();
    await expect.poll(() => syncRequests).toBe(1);
    await expect(page.getByText('기사집배신에서 호수 폴더를 찾지 못했습니다.')).toBeVisible();
    await page.getByRole('button', { name: '프로필', exact: true }).click();
    await page.getByRole('button', { name: 'NAS 연결 끊기', exact: true }).click();
    await expect(page).toHaveURL(/#\/profile$/);
    await expect(page.getByRole('heading', { name: '프로필', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'NAS 연결', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'NAS 연결 끊기', exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  });
}
