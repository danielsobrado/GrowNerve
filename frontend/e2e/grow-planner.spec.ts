import { expect, test } from '@playwright/test';

test('links a design to the farm, compares readings, uses advice and plans the grow', async ({ page }) => {
  test.setTimeout(420_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('./');
  await page.getByRole('button', { name: 'Load pilot example' }).click();
  await expect(page.getByRole('heading', { name: 'Farm overview' })).toBeVisible();
  const open = async (screen: string) => {
    if ((page.viewportSize()?.width ?? 1280) <= 780) await page.getByRole('button', { name: 'Open navigation' }).click();
    await page.locator('.gn-sidebar').getByRole('button', { name: screen, exact: true }).click();
  };
  const openDesigner = async () => {
    await open('3D Twin');
    await page.getByRole('button', { name: 'Tent layout', exact: true }).click();
    await expect(page.locator('canvas')).toHaveAttribute('data-tent-layout', /"version":2/, { timeout: 60_000 });
    const library = page.getByRole('button', { name: 'Close equipment library' });
    if (await library.isVisible()) await library.click();
  };
  const tab = (name: string) => page.getByRole('tab', { name, exact: true }).click();
  await openDesigner();
  await page.getByLabel('Start from a template').selectOption('climate_room');
  await expect(page.locator('canvas')).toHaveAttribute('data-tent-layout', /Controlled climate room/, { timeout: 60_000 });

  await tab('Live');
  await page.getByLabel('Farm zone of this layout').selectOption({ label: 'Tent 01 · 3 × 3 ft' });
  await page.getByRole('button', { name: 'Link matching' }).click();
  await expect(page.locator('canvas')).toHaveAttribute('data-tent-layout', /"link":\{"type":"device"/, { timeout: 60_000 });
  await page.getByRole('button', { name: 'Follow real settings' }).click();
  const correct = page.getByRole('button', { name: 'Correct the model' });
  await expect(correct).toBeEnabled({ timeout: 120_000 });
  await correct.click();
  // The pilot's readings wander, so the model may explain them or say that it cannot.
  const use = page.getByRole('button', { name: 'Use these corrections' }), declined = page.getByText('do not explain the climate readings');
  await expect(use.or(declined).first()).toBeVisible();
  if (await use.isVisible()) {
    await use.click();
    await expect(page.getByRole('button', { name: 'Remove corrections' })).toBeVisible();
  }

  await tab('Day');
  await expect(page.getByText('Simulated for this schedule.')).toBeVisible({ timeout: 120_000 });
  await expect(page.getByRole('img', { name: 'Air temperature over a day' })).toBeVisible();

  await tab('Advice');
  await page.getByRole('button', { name: 'Find improvements' }).click();
  await page.getByRole('button', { name: /^Use: Water \d+ times? a day/ }).click({ timeout: 180_000 });
  await expect(page.locator('canvas')).not.toHaveAttribute('data-tent-layout', /"waterMl":400/, { timeout: 60_000 });

  await tab('Plan');
  await page.getByLabel('Electricity, per kWh').fill('0.2');
  await page.getByLabel('Electricity, per kWh').press('Enter');
  await expect(page.getByText('4 × Cucumber vine').first()).toBeVisible();
  await page.getByRole('button', { name: 'Add to grow cycles' }).click();
  await expect(page.getByText('Planned cycles are in Grow cycles.')).toBeVisible();

  // The farm keeps the design even when this browser's own draft is gone.
  const saved = await page.locator('canvas').getAttribute('data-tent-layout');
  await page.waitForTimeout(2500);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await openDesigner();
  const parts = (text: string) => { const { items, plan, zoneId, calibration } = JSON.parse(text); return { items: items.length, linked: items.filter((item: { link?: unknown }) => item.link).length, plan, zoneId, calibration }; };
  expect(parts((await page.locator('canvas').getAttribute('data-tent-layout'))!)).toEqual(parts(saved!));
  await open('Grow Cycles');
  await expect(page.getByLabel('Grow cycle', { exact: true })).toContainText('Cucumber vine');
  expect(errors).toEqual([]);
});
