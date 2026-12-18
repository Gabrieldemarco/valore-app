// @ts-check
const { test, expect } = require('@playwright/test');

test.describe('Páginas estáticas', () => {

  test('index.html se sirve en /', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('body')).toBeVisible();
  });

  test('landing.html se sirve en /landing', async ({ page }) => {
    await page.goto('/landing?tenant=test-pelu');
    await expect(page).toHaveTitle(/Velsoie/);
  });

  test('404 personalizada para ruta inexistente', async ({ page }) => {
    await page.goto('/ruta-que-no-existe');
    await expect(page.locator('body')).toBeVisible();
    await expect(page.getByRole('heading', { name: /no encontrado|not found|404/i })).toBeVisible();
  });

  test('/staff/register se sirve', async ({ page }) => {
    await page.goto('/staff/register');
    await expect(page.locator('form')).toBeVisible();
  });

  test('/staff/forgot-password se sirve', async ({ page }) => {
    await page.goto('/staff/forgot-password');
    await expect(page.locator('body')).toBeVisible();
  });

  test('/admin/dashboard sin token redirige', async ({ page }) => {
    await page.goto('/admin/dashboard');
    await expect(page).toHaveURL(/\/admin\/login$/);
    await expect(page.locator('form')).toBeVisible();
  });
});
