import { config as loadEnv } from 'dotenv';
import { chromium } from 'playwright';

loadEnv({ path: '.env.test' });

const BASE = 'http://localhost:3000';
const OUT = 'public/tutorials/crea-ordine';
const email = process.env.E2E_OWNER_EMAIL;
const password = process.env.E2E_OWNER_PASSWORD;
const salonId = process.env.E2E_TEST_SALON_ID;
const SUPPLIER = 'Hair Pro Italia';

const shot = async (page, name) => {
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log('  shot:', name);
};

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 2,
  locale: 'it-IT',
});
const page = await context.newPage();
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('  [console.' + m.type() + ']', m.text()); });
page.on('pageerror', (e) => console.log('  [pageerror]', e.message));

try {
  // ── Login ──────────────────────────────────────────────────────────────
  console.log('login…');
  await page.goto(`${BASE}/login`);
  await page.getByLabel('Email o telefono').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole('button', { name: 'Accedi' }).click();
  await page.waitForURL(/\/(admin|select-salon|select-workspace)/, { timeout: 30000 });

  // Force the demo salon (skip /select-salon) the same way the e2e fixture does.
  await context.addCookies([{
    name: 'lume-active-salon-id', value: salonId,
    domain: 'localhost', path: '/', httpOnly: true, secure: false, sameSite: 'Lax',
  }]);

  // ── 01 — the (empty) Ordini section ──────────────────────────────────────
  console.log('ordini page…');
  await page.goto(`${BASE}/admin/ordini`);
  try { await page.getByRole('button', { name: 'Accetta' }).click({ timeout: 4000 }); } catch {}
  await page.getByText('Nessun ordine trovato').waitFor({ timeout: 15000 });
  await page.waitForTimeout(400);
  await shot(page, '01-ordini-page');

  // ── 02 — the Nuovo Ordine modal ──────────────────────────────────────────
  console.log('open modal…');
  await page.locator('[data-tour="action-order-create"]').click();
  await page.getByText('Aggiungi ordine').waitFor({ timeout: 10000 });
  await page.waitForTimeout(500);
  await shot(page, '02-nuovo-ordine');

  // ── 03 — Fornitore dropdown open ──────────────────────────────────────────
  console.log('fornitore dropdown…');
  await page.locator('[data-tour="order-form"] [role="combobox"]').first().click();
  await page.locator('[role="listbox"]').waitFor({ timeout: 8000 });
  await page.waitForTimeout(300);
  await shot(page, '03-fornitore');
  await page.getByRole('option', { name: SUPPLIER }).click();

  // ── 04 — Stato dropdown open (4 states) ───────────────────────────────────
  console.log('stato dropdown…');
  await page.locator('[data-tour="order-form"] [role="combobox"]').nth(1).click();
  await page.locator('[role="listbox"]').waitFor({ timeout: 8000 });
  await page.waitForTimeout(300);
  await shot(page, '04-stato');
  await page.getByRole('option', { name: 'In attesa' }).click();

  // datetime + save
  console.log('fill datetime + save…');
  await page.locator('[data-tour="field-order-datetime"]').fill('2026-06-15T10:00');
  await page.waitForTimeout(200);
  await page.getByRole('button', { name: 'Aggiungi' }).click();
  await page.waitForTimeout(1500);
  const toast = await page.locator('body').innerText();
  const toastLine = toast.split('\n').find((l) => /ordine|salone|errore/i.test(l));
  console.log('  post-save toast/hint:', toastLine ?? '(none)');
  await page.getByText('Aggiungi ordine').waitFor({ state: 'hidden', timeout: 10000 });

  // ── 05 — the new order in the list ────────────────────────────────────────
  console.log('order in list…');
  await page.goto(`${BASE}/admin/ordini`);
  await page.locator('table tbody tr').first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(500);
  await shot(page, '05-ordine-elenco');

  // ── 06 — the order detail page ────────────────────────────────────────────
  console.log('order detail…');
  await page.getByRole('button', { name: 'Dettaglio' }).first().click();
  await page.waitForURL(/\/admin\/ordini\/[0-9a-f-]+$/, { timeout: 10000 });
  await page.getByText('Fornitore').waitFor({ timeout: 10000 });
  await page.waitForTimeout(500);
  await shot(page, '06-dettaglio');

  console.log('DONE');
} catch (err) {
  console.error('FAILED:', err.message);
  try { await page.screenshot({ path: `${OUT}/_error.png` }); } catch {}
  process.exitCode = 1;
} finally {
  await browser.close();
}
