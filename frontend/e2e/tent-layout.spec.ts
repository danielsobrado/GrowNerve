import { expect, test } from '@playwright/test';
import { PerspectiveCamera, Vector3 } from 'three';

test('resizes a tent and objects, snaps placement, undoes and restores saved layouts', async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('./');
  await page.getByRole('button', { name: 'Load pilot example' }).click();
  await expect(page.getByRole('heading', { name: 'Farm overview' })).toBeVisible();
  const openTwin = async () => {
    if ((page.viewportSize()?.width ?? 1280) <= 780) await page.getByRole('button', { name: 'Open navigation' }).click();
    await page.locator('.gn-sidebar').getByRole('button', { name: '3D Twin', exact: true }).click();
    await page.getByRole('button', { name: 'Tent layout', exact: true }).click();
    await expect(page.locator('canvas')).toHaveAttribute('data-tent-layout', /"version":2/, { timeout: 60_000 });
  };
  await openTwin();
  const library = page.getByRole('complementary', { name: 'Equipment library' });
  const openLibrary = async () => { if (!(await library.isVisible())) await page.getByRole('button', { name: 'Equipment', exact: true }).click(); };
  const closeLibrary = async () => { if (await library.isVisible()) await page.getByRole('button', { name: 'Close equipment library' }).click(); };
  const add = async (name: string) => { await openLibrary(); await library.getByRole('button', { name: `Add ${name}`, exact: true }).click(); await closeLibrary(); };
  await add('Nursery pot');
  const edit = async (label: string, value: string) => { await page.getByLabel(label, { exact: true }).fill(value); await page.getByLabel(label, { exact: true }).press('Enter'); };
  await edit('Object width', '45');
  await edit('Object height', '40');
  await edit('X position', '37');
  await edit('Z position', '12');
  await expect(page.getByLabel('X position', { exact: true })).toHaveValue('40');
  await expect(page.getByLabel('Z position', { exact: true })).toHaveValue('10');
  // Exercise the actual translation handle, not just its numeric alternative.
  if (testInfo.project.name === 'chromium') {
    const canvas = page.locator('canvas');
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    if (!box) throw new Error('Missing canvas');
    const camera = new PerspectiveCamera(42, box.width / box.height, .1, 1000);
    camera.position.set(4, 3.5, 5); camera.lookAt(0, 1.3, 0); camera.updateMatrixWorld();
    const screen = (x: number) => { const point = new Vector3(x, 0, .1).project(camera); return { x: box.x + (point.x + 1) * box.width / 2, y: box.y + (1 - point.y) * box.height / 2 }; };
    const start = screen(.7), end = screen(1.1);
    await page.mouse.move(start.x, start.y); await page.mouse.down(); await page.mouse.move(end.x, end.y, { steps: 12 }); await page.mouse.up();
    await expect(page.getByLabel('X position', { exact: true })).not.toHaveValue('40');
    await edit('X position', '40');
  }
  await page.getByRole('button', { name: 'Rotate 90°' }).click();
  await expect(page.locator('canvas')).toHaveAttribute('data-tent-layout', /"rotation":90/);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('canvas')).toHaveAttribute('data-tent-layout', /"rotation":0/);
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await page.getByText('Grow tent ·', { exact: false }).click();
  await edit('Tent width', '300');
  await edit('Tent depth', '200');
  await expect(page.locator('canvas')).toHaveAttribute('data-tent-layout', /"tent":\[3,2.6,2\]/);
  await page.getByLabel('Snap grid').selectOption('0.25');
  await expect(page.getByLabel('X position', { exact: true })).toHaveValue('50');
  await add('Clip fan');
  await add('pH probe');
  await page.getByRole('button', { name: 'Place on grid' }).click();
  const canvas = page.locator('canvas');
  const rect = await canvas.boundingBox();
  if (!rect) throw new Error('Missing canvas');
  const beforePlacement = await canvas.getAttribute('data-tent-layout');
  await canvas.click({ position: { x: rect.width * .52, y: rect.height * .70 } });
  await expect(canvas).not.toHaveAttribute('data-tent-layout', beforePlacement!);
  await page.screenshot({ path: testInfo.outputPath('tent-layout.png'), fullPage: true });
  const saved = await canvas.getAttribute('data-tent-layout');
  await page.reload();
  await openTwin();
  await expect(page.locator('canvas')).toHaveAttribute('data-tent-layout', saved!);
  expect(errors).toEqual([]);
});

test('places from the library, plugs plants into a reservoir and carries them along', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Pointer hover placement needs a mouse.');
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // Tall enough to keep the whole floor on screen without scrolling between pointer moves.
  await page.setViewportSize({ width: 1500, height: 1250 });
  await page.goto('./');
  await page.getByRole('button', { name: 'Load pilot example' }).click();
  await page.locator('.gn-sidebar').getByRole('button', { name: '3D Twin', exact: true }).click();
  await page.getByRole('button', { name: 'Tent layout', exact: true }).click();
  const canvas = page.locator('canvas');
  await expect(canvas).toHaveAttribute('data-tent-layout', /"version":2/, { timeout: 60_000 });
  type Item = { id: string; kind: string; position: number[]; parentId?: string; socket?: string };
  const items = async (): Promise<Item[]> => JSON.parse((await canvas.getAttribute('data-tent-layout'))!).items;
  const box = (await canvas.boundingBox())!;
  const camera = new PerspectiveCamera(42, box.width / box.height, .1, 1000);
  camera.position.set(4, 3.5, 5); camera.lookAt(0, 1.3, 0); camera.updateMatrixWorld();
  const screen = (x: number, y: number, z: number) => { const point = new Vector3(x, y, z).project(camera); return [box.x + (point.x + 1) * box.width / 2, box.y + (1 - point.y) * box.height / 2] as const; };

  await page.getByRole('button', { name: 'Place DWC reservoir', exact: true }).click();
  await page.mouse.move(...screen(.4, 0, .4), { steps: 4 });
  await page.mouse.click(...screen(.4, 0, .4));
  await expect.poll(async () => (await items()).map((item) => item.kind)).toEqual(['reservoir']);
  const tank = (await items())[0];
  expect(tank.position[0]).toBeCloseTo(.4, 1);

  // With the reservoir selected, the library's plus button fills its net cups.
  await page.getByRole('button', { name: 'Add Lettuce plant', exact: true }).click();
  await expect.poll(async () => (await items())[1]?.socket).toBe('cup_1');
  const before = (await items())[1];
  expect(before.parentId).toBe(tank.id);

  await page.keyboard.press('Escape');
  await page.mouse.move(...screen(tank.position[0] + .2, .2, tank.position[2] + .32));
  await page.mouse.down();
  await page.mouse.move(...screen(tank.position[0] - .3, .2, tank.position[2] + .32), { steps: 10 });
  await page.mouse.up();
  await expect.poll(async () => (await items())[0].position[0]).toBeLessThan(tank.position[0] - .1);
  const after = await items();
  expect(after[1].position[0] - after[0].position[0]).toBeCloseTo(before.position[0] - tank.position[0], 3);

  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await items())[0].position[0]).toBeCloseTo(tank.position[0], 3);
  for (const overlay of ['Condition map', 'Airflow', 'Sensor coverage', 'Labels']) await page.getByRole('button', { name: overlay, exact: true }).click();
  await page.getByLabel('Start from a template').selectOption('tomato_pots');
  await expect.poll(async () => (await items()).length, { timeout: 60_000 }).toBeGreaterThan(10);
  await page.screenshot({ path: testInfo.outputPath('designer-template.png'), timeout: 60_000 });
  expect(errors).toEqual([]);
});
