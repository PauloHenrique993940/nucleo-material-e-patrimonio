import { readFile } from 'node:fs/promises';
import { test, expect, type Page } from '@playwright/test';
const departmentId = '22222222-2222-4222-8222-222222222222';
const id = '11111111-1111-4111-8111-111111111111';
const materialId = '33333333-3333-4333-8333-333333333333';
async function fixture(
  page: Page,
  role = 'MANAGER',
  initial = 'PENDING',
  path = '/material-requests',
  authenticated = true,
  startInHistory = true,
  userDepartment = ['ADMIN', 'MANAGER'].includes(role)
    ? '44444444-4444-4444-8444-444444444444'
    : departmentId,
) {
  const targetPath = role === 'VIEWER' && path === '/material-requests' ? '/pedidos' : path;
  const order = {
    id,
    number: 1,
    status: initial,
    purpose: 'Uso da coordenação',
    createdAt: '2026-10-24T12:00:00Z',
    department: { id: departmentId, name: 'Coordenação de Tecnologia' },
    requester: { id: 'user', name: 'Pessoa Solicitante' },
    requesterName: '',
    items: [
      {
        id: 'item',
        materialId,
        code: 'PAP-01',
        name: 'Papel para impressão',
        unit: 'Un',
        quantity: 3,
        approvedQuantity: null as number | null,
      },
    ],
    events: [
      {
        id: 'event',
        status: 'PENDING',
        note: 'Pedido enviado.',
        user: { name: 'Pessoa Solicitante' },
        createdAt: '2026-10-24T12:00:00Z',
      },
    ],
  };
  const state = {
    order,
    submitted: null as null | Record<string, unknown>,
    actions: [] as string[],
    approved: null as null | { materialId: string; quantity: number }[],
    deleted: false,
    actorDepartmentId: userDepartment,
    sharedPortalAccess: false,
    selectedDepartmentId: null as string | null,
    managementAuthenticated: authenticated && !targetPath.startsWith('/pedidos'),
    portalAuthenticated: authenticated && targetPath.startsWith('/pedidos'),
  };
  if (authenticated)
    await page.addInitScript(() => {
        if (!sessionStorage.getItem('request-fixture-initialized')) {
          sessionStorage.setItem('request-fixture-initialized', 'true');
        }
      });
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    let body: unknown = [];
    if (path === '/api/auth/login' || path === '/api/auth/portal/login') {
      if (route.request().headers()['x-access-area'] === 'portal') state.portalAuthenticated = true;
      else state.managementAuthenticated = true;
      body = {
        token: path === '/api/auth/portal/login' ? 'portal-test-only' : 'test-only',
        user: {
          id: 'user',
          name: 'Pessoa Solicitante',
          role: path === '/api/auth/portal/login' ? 'VIEWER' : role,
          active: true,
          departmentId: state.sharedPortalAccess ? state.selectedDepartmentId : userDepartment,
          sharedPortalAccess: state.sharedPortalAccess,
        },
      };
    }
    if (path === '/api/auth/logout') {
      if (route.request().headers()['x-access-area'] === 'portal') state.portalAuthenticated = false;
      else state.managementAuthenticated = false;
      await route.fulfill({ status: 204, body: '' });
      return;
    }
    if (path === '/api/auth/me') {
      const area = route.request().headers()['x-access-area'];
      if ((area === 'portal' && !state.portalAuthenticated) || (area !== 'portal' && !state.managementAuthenticated)) {
        await route.fulfill({ status: 401, json: { message: 'Entre para continuar.' } });
        return;
      }
      body = {
        id: 'user',
        name: 'Pessoa Solicitante',
        role: route.request().headers()['x-access-area'] === 'portal' ? 'VIEWER' : role,
        active: true,
        departmentId: state.sharedPortalAccess ? state.selectedDepartmentId : userDepartment,
        sharedPortalAccess: state.sharedPortalAccess,
      };
    }
    if (path === '/api/material-requests/options') {
      const departments = [
        { id: departmentId, name: 'Coordenação de Tecnologia' },
        { id: '55555555-5555-4555-8555-555555555555', name: 'Coordenação Administrativa' },
      ];
      body = {
        departments: state.sharedPortalAccess
          ? state.selectedDepartmentId
            ? departments.filter((d) => d.id === state.selectedDepartmentId)
            : departments
          : [departments[0]],
        canManage: role === 'MANAGER',
        actorDepartmentId: state.sharedPortalAccess
          ? state.selectedDepartmentId
          : state.actorDepartmentId,
      };
    }
    if (path === '/api/material-requests/select-coordination') {
      state.selectedDepartmentId = route.request().postDataJSON().departmentId;
      body = {
        id: 'user',
        name: 'Acesso compartilhado',
        role: 'VIEWER',
        active: true,
        sharedPortalAccess: true,
        departmentId: state.selectedDepartmentId,
      };
    }
    if (path === '/api/material-requests/updates')
      body = {
        counts: { [order.status]: 1 },
        events: ['AUTHORIZED', 'SHIPPED', 'REJECTED'].includes(order.status)
          ? [
              {
                id: `event-${order.status}`,
                status: order.status,
                createdAt: new Date().toISOString(),
                request: { id: order.id, number: order.number, department: order.department },
              },
            ]
          : [],
      };
    if (path === '/api/material-requests/summary') body = { counts: { [order.status]: 1 } };
    if (path === '/api/materials')
      body = {
        rows: [
          {
            id: materialId,
            code: 'PAP-01',
            name: 'Papel para impressão',
            quantity: 20,
            unit: 'Un',
          },
        ],
      };
    if (path === '/api/material-requests') {
      if (route.request().method() === 'POST') {
        state.submitted = route.request().postDataJSON();
        order.requesterName = String(state.submitted?.requesterName || '');
        body = order;
      } else
        body = {
          rows: state.deleted ? [] : [order],
          total: state.deleted ? 0 : 1,
          counts: state.deleted ? {} : { [order.status]: 1 },
        };
    }
    if (path === `/api/material-requests/${id}`) body = order;
    if (path === `/api/material-requests/${id}` && route.request().method() === 'DELETE') {
      state.deleted = true;
      await route.fulfill({ status: 204, body: '' });
      return;
    }
    if (path.endsWith('/actions')) {
      const data = route.request().postDataJSON();
      state.actions.push(data.action);
      if (data.action === 'authorize') {
        state.approved = data.approvals;
        for (const item of order.items)
          item.approvedQuantity =
            data.approvals?.find(
              (approval: { materialId: string }) => approval.materialId === item.materialId,
            )?.quantity ?? item.quantity;
      }
      order.status = (
        {
          authorize: 'AUTHORIZED',
          ship: 'SHIPPED',
          receive: 'RECEIVED',
          reject: 'REJECTED',
          cancel: 'CANCELLED',
        } as Record<string, string>
      )[data.action];
      body = order;
    }
    await route.fulfill({
      status: route.request().method() === 'POST' && path === '/api/material-requests' ? 201 : 200,
      json: body,
    });
  });
  await page.goto(targetPath);
  const portal = authenticated && (role === 'VIEWER' || targetPath === '/pedidos');
  if (portal) {
    await expect(
      page.getByRole('heading', { name: 'Solicitar materiais', exact: true }),
    ).toBeVisible();
    if (startInHistory)
      await page.getByRole('button', { name: 'Meus pedidos', exact: true }).click();
    else await page.getByRole('textbox', { name: 'Buscar materiais', exact: true }).fill('Papel');
  }
  await expect(
    page.getByRole('heading', {
      name: !authenticated
        ? 'Login de pedidos'
        : targetPath === '/categories'
          ? 'Categorias'
          : portal && !startInHistory
            ? 'Solicitar materiais'
            : 'Pedidos de materiais',
      exact: true,
    }),
  ).toBeVisible();
  return state;
}
test('coordenação monta e envia um pedido pelo catálogo próprio', async ({ page }) => {
  const state = await fixture(page, 'VIEWER', 'PENDING', '/pedidos', true, false);
  const card = page
    .getByRole('article')
    .filter({ has: page.getByRole('heading', { name: 'Papel para impressão', exact: true }) });
  await card.getByRole('spinbutton').fill('4');
  await card.getByRole('button', { name: 'Adicionar Papel para impressão ao pedido' }).click();
  const cart = page.getByRole('complementary', { name: 'Seu pedido' });
  await expect(cart.getByLabel('Quantidade solicitada de Papel para impressão')).toHaveText('4');
  await expect(card.getByText('Saldo disponível: 20 Un', { exact: true })).toBeVisible();
  await cart.getByLabel('Nome do solicitante', { exact: true }).fill('Maria da Silva');
  await cart.getByLabel('Finalidade do pedido').fill('Material para uso da equipe');
  await cart.getByRole('button', { name: 'Enviar solicitação', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Pedido enviado ao almoxarifado' })).toBeVisible();
  expect(state.submitted).toMatchObject({
    departmentId,
    purpose: 'Material para uso da equipe',
    requesterName: 'Maria da Silva',
    items: [{ materialId, quantity: 4 }],
  });
  await page.getByRole('button', { name: 'Acompanhar pedido' }).click();
  await expect(page.getByRole('button', { name: 'Ver pedido' })).toBeVisible();
});
test('gestor autoriza com confirmação de baixa e registra o envio', async ({ page }) => {
  const state = await fixture(page);
  await page.getByRole('button', { name: 'Ver pedido' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Autorizar e baixar estoque' }).click();
  await expect(
    dialog.getByText(/A baixa no estoque será somente da quantidade aprovada/),
  ).toBeVisible();
  await dialog.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await expect(dialog.getByText('Autorizado', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Registrar envio' }).click();
  await dialog.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await expect(dialog.getByText('Enviado', { exact: true })).toBeVisible();
  expect(state.actions).toEqual(['authorize', 'ship']);
});
test('coordenação confirma recebimento sem botão de autorização', async ({ page }) => {
  const state = await fixture(page, 'VIEWER', 'SHIPPED');
  await page.getByRole('button', { name: 'Ver pedido' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Autorizar e baixar estoque' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Confirmar recebimento' }).click();
  await dialog.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await expect(dialog.getByText('Recebido', { exact: true })).toBeVisible();
  expect(state.actions).toEqual(['receive']);
});
test('o status muda automaticamente sem recarregar a página', async ({ page }) => {
  const state = await fixture(page, 'VIEWER');
  await expect(
    page.locator('.requests-table').getByText('Pendente', { exact: true }),
  ).toBeVisible();
  state.order.status = 'AUTHORIZED';
  await expect(
    page.locator('.requests-table').getByText('Autorizado', { exact: true }),
  ).toBeVisible({ timeout: 10000 });
});
test('painel funciona em tela de celular sem alargar a página', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixture(page, 'VIEWER');
  await expect(page.getByRole('button', { name: 'Novo pedido' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test('link compartilhado abre login e leva a coordenação aos pedidos', async ({ page }) => {
  await fixture(page, 'VIEWER', 'PENDING', '/pedidos', false);
  await expect(
    page.getByText('Entre com o acesso de pedidos fornecido pelo almoxarifado.', { exact: false }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Novo pedido' })).toHaveCount(0);
  await page.getByPlaceholder('Digite seu usuário').fill('coordenacao@example.com');
  await page.locator('input[name="password"]').fill('test-only-password');
  await page.locator('button[type="submit"]').click();
  await expect(
    page.getByRole('heading', { name: 'Solicitar materiais', exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/pedidos$/);
  await expect(page.getByRole('navigation', { name: 'Menu principal' })).toHaveCount(0);
});
test('perfil de coordenação usa a área própria de pedidos', async ({ page }) => {
  await fixture(page, 'VIEWER', 'PENDING', '/pedidos');
  await expect(page).toHaveURL(/\/pedidos$/);
  await expect(page.getByRole('button', { name: 'Novo pedido' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Menu principal' })).toHaveCount(0);
});

test('a coordenação ajusta quantidades e mantém o pedido ao consultar o histórico', async ({
  page,
}) => {
  await fixture(page, 'VIEWER', 'PENDING', '/pedidos', true, false);
  await page.getByRole('button', { name: 'Adicionar Papel para impressão ao pedido' }).click();
  const cart = page.getByRole('complementary', { name: 'Seu pedido' });
  await cart.getByRole('button', { name: 'Aumentar Papel para impressão' }).click();
  await expect(cart.getByLabel('Quantidade solicitada de Papel para impressão')).toHaveText('2');
  await page.getByRole('button', { name: 'Meus pedidos', exact: true }).click();
  await page.getByRole('button', { name: 'Solicitar materiais', exact: true }).click();
  await expect(cart.getByLabel('Quantidade solicitada de Papel para impressão')).toHaveText('2');
  await cart.getByRole('button', { name: 'Remover Papel para impressão' }).click();
  await expect(cart.getByText('Seu pedido está vazio.', { exact: true })).toBeVisible();
  await expect(cart.getByRole('button', { name: 'Enviar solicitação' })).toBeDisabled();
});
test('o catálogo e o pedido cabem no celular', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixture(page, 'VIEWER', 'PENDING', '/pedidos', true, false);
  await expect(
    page.getByRole('button', { name: 'Adicionar Papel para impressão ao pedido' }),
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test('a coordenação recebe alerta de autorização mesmo no catálogo', async ({ page }) => {
  const state = await fixture(page, 'VIEWER', 'PENDING', '/pedidos', true, false);
  await expect(page.getByRole('button', { name: 'Novidades dos pedidos: 0' })).toBeVisible();
  state.order.status = 'AUTHORIZED';
  await expect(page.getByText('Pedido autorizado!', { exact: true })).toBeVisible({
    timeout: 10000,
  });
  await expect(page.getByRole('button', { name: 'Novidades dos pedidos: 1' })).toBeVisible();
  await page.getByRole('button', { name: 'Novidades dos pedidos: 1' }).click();
  await page.getByRole('button', { name: 'Ativar som', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Som ativado', exact: true })).toBeVisible();
  await page.getByRole('link', { name: /Pedido PED-00001 autorizado/ }).click();
  await expect(page.getByRole('dialog', { name: 'Pedido PED-00001' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Novidades dos pedidos: 0' })).toBeVisible();
});
test('os avisos lidos não reaparecem como novos após atualizar a página', async ({ page }) => {
  await fixture(page, 'VIEWER', 'AUTHORIZED', '/pedidos', true, false);
  await page.getByRole('button', { name: 'Novidades dos pedidos: 1' }).click();
  await page.getByRole('button', { name: 'Marcar como lidas' }).click();
  await expect(page.getByRole('button', { name: 'Novidades dos pedidos: 0' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Novidades dos pedidos: 0' })).toBeVisible();
});

test('emite sinal sonoro quando chega uma autorização nova', async ({ page }) => {
  const state = await fixture(page, 'VIEWER', 'PENDING', '/pedidos', true, false);
  await page.evaluate(() => {
    const target = window as unknown as { requestTestTones: number };
    target.requestTestTones = 0;
    const original = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function () {
      target.requestTestTones += 1;
      return original.call(this);
    };
  });
  await page.getByRole('button', { name: 'Novidades dos pedidos: 0' }).click();
  await page.getByRole('button', { name: 'Ativar som', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Som ativado', exact: true })).toBeVisible();
  state.order.status = 'AUTHORIZED';
  await expect
    .poll(
      () =>
        page.evaluate(() => (window as unknown as { requestTestTones: number }).requestTestTones),
      { timeout: 10000 },
    )
    .toBe(2);
});

test('gestão aguarda recebimento pela coordenação e não pode confirmar', async ({ page }) => {
  await fixture(page, 'MANAGER', 'SHIPPED');
  await page.getByRole('button', { name: 'Ver pedido' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Confirmar recebimento' })).toHaveCount(0);
  await expect(
    dialog.getByText(/Aguardando a confirmação de recebimento pela coordenação solicitante/),
  ).toBeVisible();
});
test('o ícone de atualização gira enquanto busca os pedidos', async ({ page }) => {
  await fixture(page, 'MANAGER');
  let release: (() => void) | undefined;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/material-requests?**', async (route) => {
    await waiting;
    await route.fallback();
  });
  const refresh = page.getByRole('button', { name: 'Atualizar pedidos', exact: true });
  await refresh.click();
  await expect(refresh).toHaveAttribute('aria-busy', 'true');
  await expect(refresh.locator('svg')).toHaveClass(/refresh-spinning/);
  await expect(refresh).toBeDisabled();
  release!();
  await expect(refresh).toBeEnabled();
  await expect(refresh.locator('svg')).not.toHaveClass(/refresh-spinning/);
});

test('salva cópia completa do pedido para levar no pendrive', async ({ page }) => {
  await fixture(page, 'VIEWER', 'PENDING');
  await page.getByRole('button', { name: 'Ver pedido' }).click();
  const dialog = page.getByRole('dialog');
  const dataDownload = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Salvar dados', exact: true }).click();
  const data = await dataDownload;
  expect(data.suggestedFilename()).toBe('PED-00001.json');
  const snapshot = JSON.parse(await readFile((await data.path())!, 'utf8'));
  expect(snapshot).toMatchObject({
    format: 'nucleo-material-request',
    version: 1,
    request: {
      number: 1,
      purpose: 'Uso da coordenação',
      department: { name: 'Coordenação de Tecnologia' },
      items: [{ quantity: 3, code: 'PAP-01' }],
    },
  });
  const pdfDownload = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Salvar PDF', exact: true }).click();
  const pdf = await pdfDownload;
  expect(pdf.suggestedFilename()).toBe('PED-00001.pdf');
  expect((await readFile((await pdf.path())!)).subarray(0, 5).toString()).toBe('%PDF-');
});
test('exclui um pedido pendente após confirmar o número', async ({ page }) => {
  const state = await fixture(page, 'VIEWER', 'PENDING');
  await page.getByRole('button', { name: 'Ver pedido' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Excluir pedido', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Confirmar exclusão' })).toBeDisabled();
  await dialog.getByLabel('Digite PED-00001 para confirmar').fill('PED-00001');
  await dialog.getByRole('button', { name: 'Confirmar exclusão' }).click();
  await expect(dialog).not.toBeVisible();
  expect(state.deleted).toBe(true);
  await expect(page.getByRole('button', { name: 'Ver pedido' })).toHaveCount(0);
});
test('não oferece exclusão de pedido autorizado', async ({ page }) => {
  await fixture(page, 'VIEWER', 'AUTHORIZED');
  await page.getByRole('button', { name: 'Ver pedido' }).click();
  await expect(
    page.getByRole('dialog').getByRole('button', { name: 'Excluir pedido', exact: true }),
  ).toHaveCount(0);
});

test('setor solicitante vê confirmação mesmo com perfil de gestor', async ({ page }) => {
  const state = await fixture(
    page,
    'MANAGER',
    'SHIPPED',
    '/material-requests',
    true,
    true,
    departmentId,
  );
  await page.getByRole('button', { name: 'Ver pedido' }).click();
  const dialog = page.getByRole('dialog');
  await expect(
    dialog.getByText(/Aguardando a confirmação de recebimento pela coordenação solicitante/),
  ).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Confirmar recebimento', exact: true }).click();
  await dialog.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await expect(dialog.getByText('Recebido', { exact: true })).toBeVisible();
  expect(state.actions).toEqual(['receive']);
});

test('a confirmação usa o setor atual consultado no servidor', async ({ page }) => {
  const state = await fixture(page, 'MANAGER', 'SHIPPED', '/material-requests');
  state.actorDepartmentId = departmentId;
  await page.reload();
  await page.getByRole('button', { name: 'Ver pedido' }).click();
  await expect(
    page.getByRole('dialog').getByRole('button', { name: 'Confirmar recebimento', exact: true }),
  ).toBeVisible();
});

test('sair do portal mantém o link aberto no login da coordenação', async ({ page }) => {
  await fixture(page, 'VIEWER', 'PENDING', '/pedidos', true, false);
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await expect(page).toHaveURL(/\/pedidos\/login$/);
  await expect(page.getByRole('heading', { name: 'Login de pedidos', exact: true })).toBeVisible();
  await expect(page.getByPlaceholder('Digite seu usuário')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('nucleo-portal-token'))).toBeNull();
});
for (const status of [204, 500]) {
  test(`sair do almoxarifado volta ao login da gestao (API ${status})`, async ({ page }) => {
    await fixture(page, 'ADMIN');
    await page.route('**/api/auth/logout', async (route) => {
      expect(route.request().method()).toBe('POST');
      expect(route.request().headers()['x-access-area']).toBe('management');
      await route.fulfill({
        status,
        ...(status === 500
          ? { contentType: 'application/json', body: JSON.stringify({ message: 'Falha ao sair' }) }
          : {}),
      });
    });
    await page.getByRole('button', { name: 'Sair', exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
    expect(new URL(page.url()).pathname).toBe('/login');
    await expect(page.getByRole('heading', { name: 'Acesse sua conta', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Login de pedidos', exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('nucleo-token'))).toBeNull();
    await page.reload();
    expect(new URL(page.url()).pathname).toBe('/login');
    await expect(page.getByRole('heading', { name: 'Acesse sua conta', exact: true })).toBeVisible();
  });
}
test('login de pedidos é separado da gestão e o portal não oferece voltar à gestão', async ({
  page,
}) => {
  await fixture(page, 'VIEWER', 'PENDING', '/pedidos/login', false);
  await expect(page.getByRole('heading', { name: 'Login de pedidos', exact: true })).toBeVisible();
  await expect(page.getByText('Portal das coordenações', { exact: true })).toBeVisible();
  await page.getByPlaceholder('Digite seu usuário').fill('coordenacao@example.com');
  await page.locator('input[name="password"]').fill('test-only-password');
  await page.locator('button[type="submit"]').click();
  await expect(
    page.getByRole('heading', { name: 'Solicitar materiais', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Voltar à gestão' })).toHaveCount(0);
});

test('portal exige sua própria conta mesmo com gestão conectada e não encerra a gestão ao sair', async ({
  page,
}) => {
  await fixture(page, 'MANAGER');
  expect(await page.evaluate(() => localStorage.getItem('nucleo-token'))).toBeNull();
  await page.goto('/pedidos/login');
  await expect(page.getByRole('heading', { name: 'Login de pedidos', exact: true })).toBeVisible();
  await page.getByPlaceholder('Digite seu usuário').fill('conta-propria-coordenacao@example.com');
  await page.locator('input[name="password"]').fill('senha-propria-da-coordenacao');
  await page.locator('button[type="submit"]').click();
  await expect(
    page.getByRole('heading', { name: 'Solicitar materiais', exact: true }),
  ).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('nucleo-portal-token'))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('nucleo-token'))).toBeNull();
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent('session-expired', { detail: { area: 'management' } })),
  );
  await expect(
    page.getByRole('heading', { name: 'Solicitar materiais', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Login de pedidos', exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('nucleo-portal-token'))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('nucleo-token'))).toBeNull();
  await page.goto('/material-requests');
  await expect(
    page.getByRole('heading', { name: 'Pedidos de materiais', exact: true }),
  ).toBeVisible();
});

test('formulário de pedidos não reutiliza o usuário lembrado da gestão', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem('nucleo-remembered-login', 'gestao@example.com'),
  );
  await fixture(page, 'VIEWER', 'PENDING', '/pedidos/login', false);
  const form = page.locator('#pedidos-login-form');
  await expect(form.locator('input[name="login"]')).toHaveValue('');
  await expect(form.locator('input[name="login"]')).toHaveAttribute(
    'autocomplete',
    'section-pedidos username',
  );
  await expect(form.locator('input[name="password"]')).toHaveValue('');
  await expect(form.locator('input[name="password"]')).toHaveAttribute(
    'autocomplete',
    'section-pedidos current-password',
  );
});

test('login compartilhado exige escolher coordenação antes de solicitar e preserva o setor ao atualizar', async ({
  page,
}) => {
  const state = await fixture(page, 'VIEWER', 'PENDING', '/pedidos/login', false);
  state.sharedPortalAccess = true;
  await page.getByPlaceholder('Digite seu usuário').fill('pedidos@example.com');
  await page.locator('input[name="password"]').fill('senha-compartilhada-exclusiva');
  await page.locator('button[type="submit"]').click();
  await expect(
    page.getByRole('heading', { name: 'Qual é a sua coordenação?', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enviar solicitação', exact: true })).toHaveCount(
    0,
  );
  await page.getByRole('combobox', { name: 'Coordenação / setor' }).fill('tecnologia');
  await page.getByRole('option', { name: 'Coordenação de Tecnologia', exact: true }).click();
  await page.getByRole('button', { name: 'Entrar na coordenação', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Solicitar materiais', exact: true }),
  ).toBeVisible();
  expect(state.selectedDepartmentId).toBe(departmentId);
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Solicitar materiais', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Qual é a sua coordenação?', exact: true }),
  ).toHaveCount(0);
});

test('menu de coordenação filtra sem acentos e aceita seleção pelo teclado', async ({ page }) => {
  const state = await fixture(page, 'VIEWER', 'PENDING', '/pedidos/login', false);
  state.sharedPortalAccess = true;
  await page.getByPlaceholder('Digite seu usuário').fill('pedidos@example.com');
  await page.locator('input[name="password"]').fill('senha-compartilhada-exclusiva');
  await page.locator('button[type="submit"]').click();
  const selection = page.getByRole('combobox', { name: 'Coordenação / setor' });
  await selection.fill('administrativa');
  await expect(page.getByRole('option')).toHaveCount(1);
  await selection.press('Enter');
  await expect(selection).toHaveValue('Coordenação Administrativa');
  await page.getByRole('button', { name: 'Entrar na coordenação', exact: true }).click();
  expect(state.selectedDepartmentId).toBe('55555555-5555-4555-8555-555555555555');
});

test('salva PDF e dados na pasta escolhida pelo usuário', async ({ page }) => {
  await page.addInitScript(() => {
    const files: { name: string; text: string }[] = [];
    Object.assign(window, {
      __savedRequests: files,
      showDirectoryPicker: async () => ({
        getFileHandle: async (name: string) => ({
          createWritable: async () => ({
            write: async (blob: Blob) => {
              files.push({ name, text: await blob.text() });
            },
            close: async () => {},
          }),
        }),
      }),
    });
  });
  await fixture(page, 'VIEWER', 'PENDING');
  await page.getByRole('button', { name: 'Ver pedido' }).click();
  await page.getByRole('button', { name: 'Salvar em uma pasta', exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __savedRequests: unknown[] }).__savedRequests.length,
      ),
    )
    .toBe(2);
  const files = await page.evaluate(
    () =>
      (window as unknown as { __savedRequests: { name: string; text: string }[] }).__savedRequests,
  );
  expect(files.map((file) => file.name)).toEqual(['PED-00001.pdf', 'PED-00001.json']);
  expect(files[0].text.startsWith('%PDF-')).toBe(true);
  expect(JSON.parse(files[1].text).request.items[0].quantity).toBe(3);
});

test('exclusão na lista exige confirmar o número do pedido', async ({ page }) => {
  const state = await fixture(page, 'VIEWER', 'PENDING');
  await page.getByRole('button', { name: 'Excluir pedido PED-00001', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Confirmar exclusão' })).toBeDisabled();
  expect(state.deleted).toBe(false);
  await dialog.getByLabel('Digite PED-00001 para confirmar').fill('PED-00001');
  await dialog.getByRole('button', { name: 'Confirmar exclusão' }).click();
  await expect(dialog).not.toBeVisible();
  expect(state.deleted).toBe(true);
});

test('login e escolha da coordenação se ajustam ao celular', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await fixture(page, 'VIEWER', 'PENDING', '/pedidos/login', false);
  state.sharedPortalAccess = true;
  await page.screenshot({ path: '../.artifacts/pedidos-login-mobile.png', fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  );
  await page.getByPlaceholder('Digite seu usuário').fill('pedidos@example.com');
  await page.locator('input[name="password"]').fill('senha-compartilhada-exclusiva');
  await page.locator('button[type="submit"]').click();
  await expect(
    page.getByRole('heading', { name: 'Qual é a sua coordenação?', exact: true }),
  ).toBeVisible();
  await page.getByRole('combobox', { name: 'Coordenação / setor' }).fill('coordenacao');
  await page.screenshot({ path: '../.artifacts/pedidos-coordenacao-mobile.png', fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: '../.artifacts/pedidos-coordenacao-desktop.png', fullPage: true });
});

test('lista de categorias mostra o nome completo sem o código numérico', async ({ page }) => {
  await fixture(page, 'MANAGER', 'PENDING', '/categories');
  await page.route('**/api/categories*', (route) =>
    route.fulfill({
      json: [
        { id: 'category', name: '53.40 — FERRAMENTAS DIVERSAS', description: '', active: true },
      ],
    }),
  );
  await page.reload();
  await expect(page.getByRole('cell', { name: 'FERRAMENTAS DIVERSAS', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: /53\.40/ })).toHaveCount(0);
  await page.getByRole('link', { name: 'Materiais', exact: true }).click();
  const category = page.getByRole('combobox', { name: 'Categoria', exact: true });
  await category.fill('ferramentas');
  await expect(
    page.getByRole('option', { name: 'FERRAMENTAS DIVERSAS', exact: true }),
  ).toBeVisible();
  await page.getByRole('option', { name: 'FERRAMENTAS DIVERSAS', exact: true }).click();
  await expect(category).toHaveValue('FERRAMENTAS DIVERSAS');
});

test('núcleo informa quantidade aprovada e ela aparece no pedido e nos dados salvos', async ({
  page,
}) => {
  const state = await fixture(page, 'MANAGER', 'PENDING');
  await page.getByRole('button', { name: 'Ver pedido', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Autorizar e baixar estoque', exact: true }).click();
  const quantity = dialog.getByRole('spinbutton', {
    name: 'Quantidade aprovada de Papel para impressão',
  });
  await expect(quantity).toHaveValue('3');
  await quantity.fill('1');
  await dialog.getByRole('button', { name: 'Aprovar quantidade solicitada', exact: true }).click();
  await expect(quantity).toHaveValue('3');
  await quantity.fill('0');
  await expect(dialog.getByRole('button', { name: 'Confirmar', exact: true })).toBeDisabled();
  await quantity.fill('2');
  await dialog.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await expect(dialog.getByText('Aprovado: 2 Un', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Solicitado: 3 Un', { exact: true })).toBeVisible();
  expect(state.approved).toEqual([{ materialId, quantity: 2 }]);
  const pendingDownload = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Salvar dados', exact: true }).click();
  const download = await pendingDownload;
  const snapshot = JSON.parse(await readFile((await download.path())!, 'utf8'));
  expect(snapshot.request.items[0]).toMatchObject({ quantity: 3, approvedQuantity: 2 });
  await page.getByRole('button', { name: 'Fechar janela' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Ver pedido', exact: true }).click();
  await expect(page.getByRole('dialog').getByText('Aprovado: 2 Un', { exact: true })).toBeVisible();
});

test('material com saldo zero mostra saldo e bloqueia adição', async ({ page }) => {
  await fixture(page, 'VIEWER', 'PENDING', '/pedidos', true, false);
  await page.route('**/api/materials?*', (route) =>
    route.fulfill({
      json: {
        rows: [
          { id: materialId, code: 'PAP-01', name: 'Papel para impressão', quantity: 0, unit: 'Un' },
        ],
        total: 1,
      },
    }),
  );
  await page.reload();
  await page.getByRole('textbox', { name: 'Buscar materiais', exact: true }).fill('Papel');
  await expect(page.getByText('Sem estoque · saldo: 0', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Adicionar Papel para impressão ao pedido' }),
  ).toBeDisabled();
  await expect(
    page.getByRole('spinbutton', { name: 'Quantidade de Papel para impressão' }),
  ).toBeDisabled();
  await expect(page.getByText('Seu pedido está vazio.', { exact: true })).toBeVisible();
});

test('próxima página mantém os cartões e impede avanços repetidos enquanto carrega', async ({
  page,
}) => {
  await fixture(page, 'VIEWER', 'PENDING', '/pedidos', true, false);
  let release: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const pages: number[] = [];
  await page.route('**/api/materials?*', async (route) => {
    const current = Number(new URL(route.request().url()).searchParams.get('page'));
    pages.push(current);
    if (current === 2) await gate;
    await route.fulfill({
      json: {
        rows: [
          {
            id: materialId,
            code: 'PAP-01',
            name: current === 1 ? 'Papel para impressão' : 'Material da página dois',
            quantity: 20,
            unit: 'Un',
          },
        ],
        total: 36,
      },
    });
  });
  await page.reload();
  await page.getByRole('textbox', { name: 'Buscar materiais', exact: true }).fill('Papel');
  await expect(
    page.getByRole('heading', { name: 'Papel para impressão', exact: true }),
  ).toBeVisible();
  const next = page.getByRole('button', { name: 'Próxima', exact: true });
  await next.click();
  await expect(next).toBeDisabled();
  await expect(
    page.getByRole('heading', { name: 'Papel para impressão', exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Atualizando catálogo…', { exact: true })).toBeVisible();
  expect(pages).not.toContain(3);
  release!();
  await expect(
    page.getByRole('heading', { name: 'Material da página dois', exact: true }),
  ).toBeVisible();
  await expect(next).toBeEnabled();
  await expect(page.getByText('Página 2 de 3', { exact: true })).toBeVisible();
});

test('catálogo só mostra materiais pesquisados e remove resultados antigos ao mudar a busca', async ({
  page,
}) => {
  await fixture(page, 'VIEWER', 'PENDING', '/pedidos', true, false);
  const queries: string[] = [];
  let release: () => void = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/materials?*', async (route) => {
    const query = new URL(route.request().url()).searchParams.get('q') || '';
    queries.push(query);
    if (query === 'conector') await pending;
    await route.fulfill({
      json: {
        rows:
          query === 'inexistente'
            ? []
            : [
                {
                  id: materialId,
                  code: 'MAT-01',
                  name: query === 'conector' ? 'Conector coaxial' : 'Papel para impressão',
                  quantity: 20,
                  unit: 'Un',
                },
              ],
        total: query === 'inexistente' ? 0 : 1,
      },
    });
  });
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Qual material você precisa?', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
  expect(queries).toEqual([]);
  const search = page.getByRole('textbox', { name: 'Buscar materiais', exact: true });
  await search.fill('papel');
  await expect(
    page.getByRole('heading', { name: 'Papel para impressão', exact: true }),
  ).toBeVisible();
  await search.fill('conector');
  await expect(
    page.getByRole('heading', { name: 'Papel para impressão', exact: true }),
  ).toHaveCount(0);
  release();
  await expect(page.getByRole('heading', { name: 'Conector coaxial', exact: true })).toBeVisible();
  await search.fill('inexistente');
  await expect(
    page.getByText('Nenhum material encontrado. Tente outro nome ou código.', { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
  await search.fill('');
  await expect(
    page.getByRole('heading', { name: 'Qual material você precisa?', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
  expect(queries).not.toContain('');
});
