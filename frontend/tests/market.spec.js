import { expect, test } from '@playwright/test';

test('算力市场打开即显示资源并可切换到八卡包年', async ({ page }) => {
  await page.goto('/#/market');
  const gpu = page.locator('[data-gpu="gpu-4090d"]');
  await expect(gpu).toBeVisible();
  await expect(gpu.locator('.market-card-price')).toContainText('913');

  await page.getByRole('button', { name: '包年', exact: true }).click();
  await page.locator('[data-market-cards="8"]').click();
  await expect(gpu.locator('.market-card-price')).toContainText('87,600');
  await expect(page.locator('#market-estimate')).toContainText('87,600');

  await gpu.getByRole('button', { name: /规格详情/ }).click();
  await expect(page.getByRole('dialog', { name: /4090D/ })).toBeVisible();
});

test('从首页试算入口返回时清除其他品类和搜索条件', async ({ page }) => {
  await page.goto('/#/market');
  await page.locator('[role=tab][data-market-category="server"]').click();
  await page.locator('#market-search').fill('不存在的设备');
  await page.locator('.site-header .brand').click();
  await page.locator('.hero-buttons a[href^="#/market"]').click();
  await expect(page.locator('[role=tab][data-market-category="rental"]')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#market-search')).toHaveValue('');
  await expect(page.locator('[data-gpu="gpu-4090d"]')).toBeVisible();
});
