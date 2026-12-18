// @ts-check
const { test, expect } = require('@playwright/test');

test.describe('Landing page pública', () => {

  test('carga y muestra contenido del negocio', async ({ page }) => {
    await page.goto('/p/test-pelu');
    await expect(page.locator('.landing-view h1')).toHaveText('Peluquería Test');
    await expect(page.locator('#reservar')).toBeAttached();
  });

  test('el formulario de booking se renderiza después de cargar', async ({ page }) => {
    await page.goto('/p/test-pelu');
    const booking = page.locator('#reservar');
    await expect(booking.locator('.booking-container')).toBeVisible();
    await expect(booking.locator('.step-content button.btn-primary')).toBeVisible();
  });

  test('la información de servicios se carga desde la API', async ({ page }) => {
    // Llamar directamente a la API de servicios
    const response = await page.goto('/p/test-pelu/services');
    expect(response?.status()).toBe(200);
    const body = await response?.json();
    expect(body.services.length).toBeGreaterThanOrEqual(1);
  });

  test('el stepper permite avanzar desde el profesional hasta la selección de fecha', async ({ page }) => {
    await page.goto('/p/test-pelu');
    const booking = page.locator('#reservar');
    await booking.scrollIntoViewIfNeeded();

    await booking.locator('.step-content button.btn-primary').click();
    const serviceCard = booking.locator('.booking-accordion .booking-service-card').first();
    await expect(serviceCard).toBeVisible();
    await serviceCard.scrollIntoViewIfNeeded();
    await serviceCard.click();
    await booking.locator('.selected-services-summary button').click();
    await expect(booking.locator('button.cal-day').first()).toBeVisible();
  });
});
