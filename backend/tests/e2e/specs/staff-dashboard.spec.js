// @ts-check
const { test, expect } = require('@playwright/test');

test.describe('Dashboard staff', () => {

  test('login y dashboard se renderiza', async ({ page, request }) => {
    const loginRes = await request.post('/api/staff/login', {
      data: { email: 'admin@test-pelu.com', password: 'test123' }
    });
    expect(loginRes.status()).toBe(200);
    const { token, name } = await loginRes.json();

    await page.goto('/staff/login');
    await page.evaluate((t) => {
      localStorage.setItem('staffToken', t.token);
      localStorage.setItem('staffName', t.name);
      localStorage.setItem('staffRole', 'admin');
    }, { token, name });

    await page.goto('/staff/dashboard');
    await expect(page.locator('body')).toBeVisible();
    await expect(page.locator('.dash-header')).toBeVisible();
  });

  test('lista turnos vía API', async ({ request }) => {
    const loginRes = await request.post('/api/staff/login', {
      data: { email: 'admin@test-pelu.com', password: 'test123' }
    });
    const { token } = await loginRes.json();

    const res = await request.get('/api/appointments', {
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body).toHaveProperty('appointments');
    expect(Array.isArray(body.appointments)).toBe(true);
  });

  test('actualiza estado de turno', async ({ request }) => {
    const loginRes = await request.post('/api/staff/login', {
      data: { email: 'admin@test-pelu.com', password: 'test123' }
    });
    const { token } = await loginRes.json();

    // Crear un turno primero
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + ((8 - tomorrow.getDay()) % 7 || 7));
    const dateStr = tomorrow.toISOString().split('T')[0];
    const svcRes = await request.get('/p/test-pelu/services');
    const svcBody = await svcRes.json();
    const serviceId = svcBody.services?.[0]?.id;

    const createRes = await request.post('/p/test-pelu/appointments', {
      data: {
        clientName: 'Dashboard Test',
        clientPhone: '+59899111222',
        clientEmail: 'dashboard-status-e2e@test.com',
        serviceId,
        appointmentDate: `${dateStr}T10:00:00.000Z`,
      }
    });
    expect(createRes.status()).toBe(201);
    const { appointment } = await createRes.json();

    const updateRes = await request.put(`/api/appointments/${appointment.id}/status`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { status: 'completed' }
    });
    expect(updateRes.status()).toBe(200);
    const updated = await updateRes.json();
    expect(updated.appointment.status).toBe('completed');
  });

  test('elimina turno', async ({ request }) => {
    const loginRes = await request.post('/api/staff/login', {
      data: { email: 'admin@test-pelu.com', password: 'test123' }
    });
    const { token } = await loginRes.json();

    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + ((8 - tomorrow.getDay()) % 7 || 7));
    const dateStr = tomorrow.toISOString().split('T')[0];
    const svcRes = await request.get('/p/test-pelu/services');
    const svcBody = await svcRes.json();
    const serviceId = svcBody.services?.[0]?.id;

    const createRes = await request.post('/p/test-pelu/appointments', {
      data: {
        clientName: 'Delete Test',
        clientPhone: '+59899333444',
        clientEmail: 'dashboard-delete-e2e@test.com',
        serviceId,
        appointmentDate: `${dateStr}T11:00:00.000Z`,
      }
    });
    expect(createRes.status()).toBe(201);
    const { appointment } = await createRes.json();

    const deleteRes = await request.delete(`/api/appointments/${appointment.id}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(deleteRes.status()).toBe(200);
  });

  test('una reserva pública aparece en los turnos del panel', async ({ page, request }) => {
    const loginRes = await request.post('/api/staff/login', {
      data: { email: 'admin@test-pelu.com', password: 'test123' }
    });
    expect(loginRes.status()).toBe(200);
    const { token, name } = await loginRes.json();

    const appointmentDate = new Date();
    const daysUntilMonday = (8 - appointmentDate.getDay()) % 7 || 7;
    appointmentDate.setDate(appointmentDate.getDate() + daysUntilMonday + 7);
    appointmentDate.setHours(12, 0, 0, 0);
    const dateStr = [
      appointmentDate.getFullYear(),
      String(appointmentDate.getMonth() + 1).padStart(2, '0'),
      String(appointmentDate.getDate()).padStart(2, '0'),
    ].join('-');
    const uniqueId = Date.now();
    const clientName = `E2E Reserva ${uniqueId}`;

    await page.goto('/p/test-pelu');
    const booking = page.locator('#reservar');
    await expect(booking).toBeAttached();
    await booking.scrollIntoViewIfNeeded();
    await booking.locator('.step-content button.btn-primary').click();
    const serviceCard = booking.locator('.booking-accordion .booking-service-card').first();
    await serviceCard.scrollIntoViewIfNeeded();
    await serviceCard.click();
    await booking.locator('.selected-services-summary button').click();

    const monthOffset = (appointmentDate.getFullYear() - new Date().getFullYear()) * 12
      + appointmentDate.getMonth() - new Date().getMonth();
    for (let month = 0; month < monthOffset; month++) {
      await booking.locator('.cal-nav').last().click();
    }
    await booking.locator('button.cal-day').filter({
      hasText: new RegExp(`^${appointmentDate.getDate()}$`)
    }).click();

    const firstSlot = booking.locator('.slot-btn').first();
    await expect(firstSlot).toBeVisible({ timeout: 15000 });
    await firstSlot.click();
    await booking.locator('#clientName').fill(clientName);
    await booking.locator('#clientPhone').fill('+59899123457');
    await booking.locator('#clientEmail').fill(`booking-${uniqueId}@test.com`);
    const bookingResponse = page.waitForResponse(response => {
      return response.request().method() === 'POST'
        && new URL(response.url()).pathname === '/p/test-pelu/appointments';
    });
    await booking.locator('.booking-client-form button[type="submit"]').click();
    expect((await bookingResponse).status()).toBe(201);
    await expect(booking.locator('.booking-success')).toBeVisible();

    const listRes = await request.get(`/api/appointments?date=${dateStr}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(listRes.status()).toBe(200);
    const listBody = await listRes.json();
    expect(listBody.appointments.some(appointment => appointment.client_name === clientName)).toBe(true);

    await page.goto('/staff/login');
    await page.evaluate((staff) => {
      localStorage.setItem('staffToken', staff.token);
      localStorage.setItem('staffName', staff.name);
      localStorage.setItem('staffRole', 'admin');
    }, { token, name });
    await page.goto('/staff/dashboard');

    const dateFilter = page.locator('input[type="date"]').first();
    await expect(dateFilter).toBeVisible();
    const filteredAppointmentsResponse = page.waitForResponse(response => {
      const url = new URL(response.url());
      return response.request().method() === 'GET'
        && url.pathname === '/api/appointments'
        && url.searchParams.get('date') === dateStr;
    });
    await dateFilter.fill(dateStr);
    expect((await filteredAppointmentsResponse).status()).toBe(200);
    await expect(page.locator('.dash-appointment-card').filter({ hasText: clientName })).toBeVisible();
  });

  test('obtiene datos del tenant', async ({ request }) => {
    const loginRes = await request.post('/api/staff/login', {
      data: { email: 'admin@test-pelu.com', password: 'test123' }
    });
    const { token } = await loginRes.json();

    const res = await request.get('/api/tenant/me', {
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body).toHaveProperty('tenant');
    expect(body.tenant.slug).toBe('test-pelu');
  });

  test('turnos y productos permanecen aislados por negocio', async ({ request }) => {
    const loginTenant = async (email) => {
      const response = await request.post('/api/staff/login', {
        data: { email, password: 'test123' }
      });
      expect(response.status()).toBe(200);
      return (await response.json()).token;
    };
    const tenantToken = await loginTenant('admin@test-pelu.com');
    const otherTenantToken = await loginTenant('admin@other-pelu.com');
    const [appointments, otherAppointments, products, otherProducts] = await Promise.all([
      request.get('/api/appointments', { headers: { Authorization: `Bearer ${tenantToken}` } }),
      request.get('/api/appointments', { headers: { Authorization: `Bearer ${otherTenantToken}` } }),
      request.get('/api/tenant/products', { headers: { Authorization: `Bearer ${tenantToken}` } }),
      request.get('/api/tenant/products', { headers: { Authorization: `Bearer ${otherTenantToken}` } }),
    ]);

    for (const response of [appointments, otherAppointments, products, otherProducts]) {
      expect(response.status()).toBe(200);
    }

    const tenantAppointments = (await appointments.json()).appointments;
    const otherTenantAppointments = (await otherAppointments.json()).appointments;
    const tenantProducts = (await products.json()).products;
    const otherTenantProductList = (await otherProducts.json()).products;

    expect(tenantAppointments.map(appointment => appointment.client_name)).toContain('Cliente Test Pelu');
    expect(tenantAppointments.map(appointment => appointment.client_name)).not.toContain('Cliente Otra Pelu');
    expect(otherTenantAppointments.map(appointment => appointment.client_name)).toContain('Cliente Otra Pelu');
    expect(otherTenantAppointments.map(appointment => appointment.client_name)).not.toContain('Cliente Test Pelu');
    expect(tenantProducts.map(product => product.name)).toContain('Producto Test Pelu');
    expect(tenantProducts.map(product => product.name)).not.toContain('Producto Otra Pelu');
    expect(otherTenantProductList.map(product => product.name)).toContain('Producto Otra Pelu');
    expect(otherTenantProductList.map(product => product.name)).not.toContain('Producto Test Pelu');
  });

  test('actualiza configuración del tenant', async ({ request }) => {
    const loginRes = await request.post('/api/staff/login', {
      data: { email: 'admin@test-pelu.com', password: 'test123' }
    });
    const { token } = await loginRes.json();

    const res = await request.put('/api/tenant/settings', {
      headers: { Authorization: `Bearer ${token}` },
      data: { business_phone: '+59899123456' }
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.tenant.business_phone).toBe('+59899123456');
  });

  test('lista staff del tenant', async ({ request }) => {
    const loginRes = await request.post('/api/staff/login', {
      data: { email: 'admin@test-pelu.com', password: 'test123' }
    });
    const { token } = await loginRes.json();

    const res = await request.get('/api/tenant/staff', {
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.staff.length).toBe(3); // Dueño + Peluquero + Reset E2E
  });

  test('sin token devuelve 401', async ({ request }) => {
    const res = await request.get('/api/appointments');
    expect(res.status()).toBe(401);
  });

  test('dashboard muestra el calendario al seleccionar esa vista', async ({ page, request }) => {
    const loginRes = await request.post('/api/staff/login', {
      data: { email: 'admin@test-pelu.com', password: 'test123' }
    });
    const { token, name } = await loginRes.json();

    await page.goto('/staff/login');
    await page.evaluate((t) => {
      localStorage.setItem('staffToken', t.token);
      localStorage.setItem('staffName', t.name);
      localStorage.setItem('staffRole', 'admin');
    }, { token, name });

    await page.goto('/staff/dashboard');
    await expect(page.locator('.dash-appointment-card')).toBeVisible();
    await expect(page.locator('#dashStaffFilterContainer')).toBeVisible();
    const calendarTab = page.getByRole('button', { name: 'Calendar', exact: true });
    await calendarTab.click();
    await expect(calendarTab).toHaveClass(/active/);
    await expect(page.locator('.fc')).toBeVisible({ timeout: 15000 });
  });

  test('dashboard muestra filtro de staff', async ({ page, request }) => {
    const loginRes = await request.post('/api/staff/login', {
      data: { email: 'admin@test-pelu.com', password: 'test123' }
    });
    const { token, name } = await loginRes.json();

    await page.goto('/staff/login');
    await page.evaluate((t) => {
      localStorage.setItem('staffToken', t.token);
      localStorage.setItem('staffName', t.name);
      localStorage.setItem('staffRole', 'admin');
    }, { token, name });

    await page.goto('/staff/dashboard');
    await expect(page.locator('#dashStaffFilterContainer')).toBeVisible();
  });

  test('dashboard muestra contenedor de turnos', async ({ page, request }) => {
    const loginRes = await request.post('/api/staff/login', {
      data: { email: 'admin@test-pelu.com', password: 'test123' }
    });
    const { token, name } = await loginRes.json();

    await page.goto('/staff/login');
    await page.evaluate((t) => {
      localStorage.setItem('staffToken', t.token);
      localStorage.setItem('staffName', t.name);
      localStorage.setItem('staffRole', 'admin');
    }, { token, name });

    await page.goto('/staff/dashboard');
    await expect(page.locator('.dash-filters')).toBeVisible();
    await expect(page.locator('.dash-empty-state, .dash-appointments-list')).toBeVisible();
  });

});
