import { test, expect } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs';
import { INDUSTRY_TOOLS } from '../../src/lib/industry-tools';
import { INDUSTRY_NAVIGATION } from '../src/data/navigation';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
let server: http.Server;

// Serve only generated Astro output: no duplicate source-root index.html.
test.beforeAll(async () => {
  server = http.createServer((req, res) => {
    const requested = decodeURIComponent((req.url || '/').split('?')[0]);
    const relative = requested.replace(/^\/+/, '');
    let file = path.resolve(dist, relative);
    if (file !== dist && !file.startsWith(dist + path.sep)) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) {
      res.writeHead(404).end('Not found');
      return;
    }
    const types: Record<string, string> = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.svg': 'image/svg+xml',
      '.json': 'application/json',
      '.png': 'image/png',
      '.woff2': 'font/woff2',
    };
    res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
    fs.createReadStream(file).pipe(res);
  });
  await new Promise<void>((resolve) => server.listen(Number(process.env.ATLAS_WEBSITE_TEST_PORT || '14321'), '127.0.0.1', resolve));
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

test('homepage explains the daily workflow and retains the interactive preview', async ({ page }) => {
  const response = await page.goto('/');
  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle(/Atlas OS/);
  await expect(page.getByRole('heading', {
    level: 1, name: /Your daily business. One clear workspace./i,
  })).toBeVisible();
  await expect(page.getByRole('heading', {
    level: 2, name: /supplier rate change/i,
  })).toBeVisible();
  await expect(page.getByText('Your team chooses what to update before sending the quote.', { exact: false })).toBeVisible();
  await expect(page.locator('#home-overview img')).toHaveCount(0);
  await expect(page.getByText('Connected Business Workflow', { exact: true })).toBeVisible();
  await expect(page.getByText('Atlas OS workflow preview', { exact: true })).toBeVisible();
  await expect(page.locator('astro-island')).not.toHaveCount(0);
  await expect(page.getByText('Website Preview', { exact: true })).toHaveCount(0);
});

test('interactive product preview really hydrates and changes content', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Sales and collections', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Commercial Invoicing' }).click();
  await expect(page.getByText('GST invoice', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Multi-UOM Inventory' }).click();
  await expect(page.locator('.atlas-workbench dd').getByText('28 coils', { exact: true })).toBeVisible();
});

test('Industries opens on desktop hover and stays open while moving to its links', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 650 });
  await page.goto('/');
  const toggle = page.getByRole('button', { name: 'Industries' });
  const panel = page.locator('#industries-panel');
  await expect(panel).toBeHidden();
  await toggle.hover();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const browse = panel.getByRole('link', { name: 'Feature directory' });
  const trigger = (await toggle.boundingBox())!;
  const link = (await browse.boundingBox())!;
  const x = trigger.x + trigger.width / 2;
  const y = link.y + link.height / 2;
  await page.mouse.move(x, y, { steps: 20 });
  await page.mouse.move(link.x + link.width / 2, y, { steps: 20 });
  await expect(browse).toBeVisible();
  await page.mouse.move(4, 4);
  await expect(panel).toBeHidden();
});

test('Industries spans the desktop header and supports keyboard dismissal', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 650 });
  await page.goto('/');
  const toggle = page.getByRole('button', { name: 'Industries' });
  const panel = page.locator('#industries-panel');
  await expect(panel).toBeHidden();
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(panel.locator('.industry-links a')).toHaveCount(INDUSTRY_NAVIGATION.length);
  await expect(panel.getByRole('link', { name: /Retail & Wholesale Counters/ })).toBeVisible();
  await expect(panel.getByRole('link', { name: /Fertilizers & Agri Inputs/ })).toBeVisible();
  await expect(panel.getByRole('link', { name: 'View all industries' })).toBeVisible();
  const bounds = await panel.boundingBox();
  const header = await page.locator('#site-header').boundingBox();
  expect(bounds?.x).toBe(header?.x);
  expect(bounds?.width).toBe(header?.width);
  await page.keyboard.press('Tab');
  await expect(panel.getByRole('link', { name: 'Inventory management', exact:true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(toggle).toBeFocused();
  await toggle.click();
  await panel.getByRole('link', { name: /Retail & Wholesale Counters/ }).click();
  await expect(page).toHaveURL(/\/workspaces\/retail-wholesale\/?$/);
});

test('on mobile the industry cards expand inside the navigation drawer', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Open Navigation Menu' }).click();
  const drawer = page.locator('#mobile-nav-menu');
  const shop = drawer.getByRole('link', { name: /Small Shops/ });
  await expect(shop).toBeHidden();
  await drawer.locator('summary').filter({ hasText: 'Industries' }).click();
  await expect(shop).toBeVisible();
  await shop.click();
  await expect(page).toHaveURL(/\/workspaces\/small-business\/?$/);
});

test('Escape closes the mobile navigation and returns keyboard focus', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const toggle = page.getByRole('button', { name: 'Open Navigation Menu' });
  await toggle.click();
  const drawer = page.locator('#mobile-nav-menu');
  await drawer.locator('summary').filter({ hasText: 'Products' }).focus();
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toBeFocused();
});

test('feature and security pages state the distributor advantage and deployment limits', async ({ page }) => {
  await page.goto('/features');
  await expect(page.getByRole('heading', {
    level: 2, name: 'Supplier Rate History & Quote Review',
  })).toBeVisible();
  await expect(page.getByText(/quotations are never silently repriced/i)).toBeVisible();

  await page.goto('/security');
  await expect(page.getByRole('heading', {
    level: 1, name: /Security controls, clearly scoped/i,
  })).toBeVisible();
  await expect(page.getByText(/test a restore before relying on them for production/i)).toBeVisible();
});

test('homepage CTAs navigate to the actual Astro pages', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'See Atlas OS in action' }).click();
  await expect(page).toHaveURL(/#product-preview$/);
  await expect(page.locator('#product-preview').getByRole('button', { name: 'Commercial Invoicing' })).toBeVisible();

  await page.getByRole('link', { name: /Explore Atlas OS/ }).click();
  await expect(page).toHaveURL(/\/product\/?$/);
  await expect(page.getByRole('heading', {
    level: 1, name: /Manage stock, sales, and payments together/i,
  })).toBeVisible();

  await page.goto('/');
  await page.getByRole('link', { name: /Request a Demo/ }).first().click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('dialog', { name: 'Arrange a walkthrough' })).toBeVisible();
  await expect(page.getByRole('dialog').getByLabel('Business type')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(page.getByRole('link', { name: /Request a Demo/ }).first()).toBeFocused();
});

test('header buttons and footer establish a readable hierarchy', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const ctas = page.locator('#site-header .site-header-cta:visible');
  await expect(ctas).toHaveCount(0);
  await expect(page.locator('a[aria-label="Customer account"]:visible')).toHaveCount(1);
  await expect(page.locator('[data-hero-pause]')).toHaveCount(0);
  for (const cta of await ctas.all()) {
    const style = await cta.evaluate((element) => {
      const { paddingInlineStart, paddingInlineEnd, gap } = getComputedStyle(element);
      return { paddingInlineStart, paddingInlineEnd, gap, height: element.getBoundingClientRect().height };
    });
    expect(style.height).toBeGreaterThanOrEqual(44);
    expect(style.paddingInlineStart).toBe(style.paddingInlineEnd);
    expect(parseFloat(style.paddingInlineStart)).toBeGreaterThanOrEqual(16);
    expect(parseFloat(style.gap)).toBeGreaterThanOrEqual(8);
  }
  const footer = page.locator('footer');
  const headingSize = await footer.locator('.footer-heading').first().evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  const linkSize = await footer.locator('.footer-link').first().evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  expect(headingSize).toBeGreaterThan(linkSize);
  const headingRows = await footer.locator('.footer-heading').evaluateAll((elements) => elements.map((heading) => heading.getBoundingClientRect().top));
  expect(new Set(headingRows).size).toBe(1);
});

test('the home introduction and scroll motion respect reduced motion', async ({ page }) => {
  await page.goto('/');
  const heading = page.getByRole('heading', { level: 1 });
  const workflow = page.getByText('Connected Business Workflow', { exact: true }).locator('..');
  await expect(page.locator('[data-hero-line]').first()).toBeVisible();
  await expect(page.locator('html')).toHaveCSS('scroll-behavior', 'smooth');
  await expect(workflow).toHaveClass(/atlas-pending/);
  await page.mouse.move(700, 350);
  await page.mouse.wheel(0, 360);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await workflow.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(workflow).toHaveClass(/atlas-revealed/);
  await expect(workflow).toHaveCSS('animation-name', 'atlas-scroll-reveal');
  await expect(workflow).toHaveCSS('opacity', '1');
  const progress = page.locator('.atlas-scroll-progress');
  if (await page.evaluate(() => CSS.supports('animation-timeline', 'scroll(root block)'))) {
    await expect.poll(() => progress.evaluate((element) => new DOMMatrixReadOnly(getComputedStyle(element).transform).a)).toBeGreaterThan(0);
  }
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await expect(workflow).toHaveClass(/atlas-revealed/);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(heading).toHaveCSS('animation-name', 'none');
  await expect(page.locator('html')).toHaveCSS('scroll-behavior', 'auto');
  await expect(progress).toBeHidden();
  await expect(workflow).toHaveCSS('opacity', '1');
  await expect(workflow).not.toHaveClass(/atlas-revealed/);
});

test('mobile cards reveal as they enter the screen and anchors clear the header', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const card = page.getByRole('heading', { name: 'Understand Your Business' }).locator('xpath=ancestor::li[1]');
  await expect(card).toHaveClass(/atlas-pending/);
  await card.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(card).toHaveClass(/atlas-revealed/);
  await expect(card).toHaveCSS('--atlas-reveal-distance', '12px');
  await expect(card).toHaveCSS('opacity', '1');

  await page.goto('/solutions#agricultural-inputs');
  await expect.poll(() => page.locator('#agricultural-inputs').evaluate((target) => {
    const offset = target.getBoundingClientRect().top - document.getElementById('site-header')!.getBoundingClientRect().bottom;
    return offset >= 0 && offset <= 32;
  })).toBe(true);
});

test('receipt template preview updates branding, layout and copies on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/receipt-templates');
  const customer = page.getByRole('article', { name: 'Customer copy' });
  await expect(customer.locator('img')).toHaveAttribute('src', '/favicon.svg');
  await page.getByLabel('Layout').selectOption('compact');
  await page.getByLabel('Business name').fill('Vijay Farm Supplies');
  await page.getByLabel('Receipt message').fill('Thanks for shopping with us.');
  await page.getByLabel('Upload your logo').setInputFiles({
    name: 'sample.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jKZEAAAAASUVORK5CYII=', 'base64'),
  });
  await expect(customer.locator('img')).toHaveAttribute('src', /^data:image\/png/);
  await page.getByRole('checkbox', { name: /preview customer and counter copies/i }).check();
  await expect(customer).toHaveClass(/atlas-receipt--compact/);
  const counter = page.getByRole('article', { name: 'Counter copy' });
  await expect(counter).toContainText('Vijay Farm Supplies');
  await expect(counter).toContainText('Thanks for shopping with us.');
  await page.getByRole('button', { name: 'Use default logo' }).click();
  await expect(counter.locator('img')).toHaveAttribute('src', '/favicon.svg');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
});

test('pricing plans and industry links lead to the right workflows', async ({ page }) => {
  await page.goto('/pricing');
  await expect(page.getByText('₹999', { exact: true })).toBeVisible();
  await expect(page.getByText('₹499', { exact: true })).toBeVisible();
  await expect(page.locator('#enterprise-network').getByText('Planned', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Discuss Stride' }).click();
  await expect(page.getByRole('form', { name: 'Request a demo' })).toContainText('Discuss Atlas Stride');
  await page.keyboard.press('Escape');
  await page.locator('footer').getByRole('link', { name: 'Explore all industries' }).click();
  await expect(page.getByRole('heading',{name:'Atlas OS by industry',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Industries',exact:true}).hover();
  await page.locator('#industries-panel').getByRole('link', { name: 'Fertilizers & Agri Inputs', exact: true }).click();
  await expect(page).toHaveURL(/\/workspaces\/agricultural-inputs\/?$/);
  await page.getByRole('link',{name:'Explore the industry workflow',exact:true}).click();
  await expect(page).toHaveURL(/\/solutions\/agricultural-inputs\/?$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('fertilizer and agri-input dealers');
  await expect(page.getByRole('form', { name: 'Request a demo' }).getByLabel('Business type')).toHaveValue('agricultural_inputs');
});

test('responsive mobile keeps the homepage example and navigation in view', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const menu = page.getByRole('button', { name: 'Open Navigation Menu' });
  await expect(menu).toBeVisible();
  await menu.click();
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#mobile-nav-menu')).toBeVisible();
  await expect(page.locator('#home-overview')).toBeVisible();
  const pageWidth = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
  }));
  expect(pageWidth.scroll).toBeLessThanOrEqual(pageWidth.viewport + 1);
});

test('industry pages have dedicated content and preselect the relevant demo business', async ({ page }) => {
  for (const [id, audience, demo] of [
    ['electrical', 'electrical distributors', 'electrical_wholesale'],
    ['electronics', 'electronics wholesalers', 'electronics'],
    ['hardware', 'hardware suppliers', 'hardware'],
    ['retail-wholesale', 'retail and wholesale counters', 'general_wholesale'],
    ['agricultural-inputs', 'fertilizer and agri-input dealers', 'agricultural_inputs'],
    ['ecommerce', 'e-commerce sellers', 'ecommerce'],
    ['small-business', 'small shops and general trade', 'general_retail'],
  ]) {
    expect((await page.goto('/solutions/' + id + '/'))?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(audience);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', new RegExp('/solutions/' + id + '/?$'));
    await expect(page.getByLabel('Business type')).toHaveValue(demo);
  }
});

test('industry detail tracks the sticky contents and supports keyboard workflow tabs', async ({ page }) => {
  await page.setViewportSize({ width: 1536, height: 950 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/solutions/retail-wholesale/');
  const rail = page.getByRole('navigation', { name: 'On this page' });
  await expect(rail.getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'location');
  const railBox = (await rail.boundingBox())!;
  const headingBox = (await page.getByRole('heading', { level: 1 }).boundingBox())!;
  expect(headingBox.x).toBeGreaterThan(railBox.x + railBox.width);
  await expect(page.getByRole('complementary', { name: 'Industry navigation' })).toHaveCSS('position', 'sticky');
  await rail.getByRole('link', { name: 'Features' }).click();
  await expect(rail.getByRole('link', { name: 'Features' })).toHaveAttribute('aria-current', 'location');
  const first = page.getByRole('tab', { name: 'Select Customer' });
  await expect(first).toHaveAttribute('aria-selected', 'true');
  await first.focus();
  await first.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Draft the Order' })).toBeFocused();
  await expect(page.getByRole('tabpanel')).toContainText('Check quantities, discounts, and taxes');
  await expect(page.getByRole('tabpanel')).not.toContainText('₹1,000');
  await expect(page.getByRole('tabpanel')).not.toContainText('City Trade Supplies');
  await page.getByText('Where do staff finish billing and record payment?', { exact: true }).click();
  await expect(page.getByText(/Use Retail Counter to draft/)).toBeVisible();
  await page.getByRole('navigation', { name: 'More industries', exact: true }).getByRole('link', { name: 'Small Shops' }).click();
  await expect(page).toHaveURL(/\/solutions\/small-business\/?$/);
});

test('industry detail fits a narrow phone and links to other industries', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/solutions/small-business/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const related = page.getByRole('navigation', { name: 'Explore more industries' });
  await expect(related.getByRole('link', { name: 'Hardware & Tools' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
});

test('desktop header centers its links and the footer links to the Atlas OS repository', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto('/');
  for (const width of [1024, 1536]) {
    await page.setViewportSize({ width, height: 800 });
    const navigation = (await page.getByRole('navigation', { name: 'Main Navigation' }).boundingBox())!;
    const header = (await page.locator('#site-header').boundingBox())!;
    const demo = (await page.locator('#site-header').locator('a[aria-label="Customer account"]:visible').boundingBox())!;
    expect(Math.abs(navigation.x + navigation.width / 2 - (header.x + header.width / 2))).toBeLessThan(2);
    expect(navigation.x + navigation.width).toBeLessThanOrEqual(demo.x);
  }
  const social = page.getByRole('navigation', { name: 'Atlas OS social links' });
  await expect(social.getByRole('link', { name: 'Atlas OS on GitHub' })).toHaveAttribute('href', 'https://github.com/YenugantiVijay/Atlas-OS');
});

test('each industry sidebar scrolls independently on desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1536, height: 840 });
  await page.goto('/solutions/retail-wholesale/');
  const contents = page.getByRole('navigation', { name: 'On this page' }).getByRole('list');
  const more = page.getByRole('navigation', { name: 'More industries', exact: true }).getByRole('list');
  for (const list of [contents, more]) {
    expect(await list.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
  }
  await contents.hover();
  await page.mouse.wheel(0, 185);
  await expect.poll(() => contents.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  expect(await more.evaluate(el => el.scrollTop)).toBe(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await more.hover();
  await page.mouse.wheel(0, 120);
  await expect.poll(() => more.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('GST has an opaque full-width menu and the calculator remains under Resources', async ({ page }) => {
  await page.setViewportSize({ width: 1536, height: 900 });
  await page.goto('/');
  const header = page.locator('#site-header');
  const toggle = header.getByRole('button', { name: 'GST', exact: true });
  const panel = header.locator('#gst-panel');
  await toggle.hover();
  await expect(panel).toBeVisible();
  expect((await panel.boundingBox())?.width).toBe((await header.boundingBox())?.width);
  await expect(panel).toHaveCSS('backdrop-filter', 'none');
  await expect(panel).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(panel.getByRole('link', { name: 'GST calculator', exact: true })).toHaveCount(0);
  const tool = panel.getByRole('link', { name: 'Input tax credit calculator', exact: true });
  const icon = tool.locator('.atlas-card-icon');
  await expect(icon).toHaveCSS('color', 'rgb(68, 86, 115)');
  await tool.hover();
  await expect(icon).toHaveCSS('color', 'rgb(109, 40, 217)');
  await tool.click();
  await expect(page).toHaveURL(/\/calculators\/input-tax-credit\/?$/);
});

test('GST calculator adds and removes GST, splits tax, and validates input on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/gst-calculator/');
  const amount = page.locator('input[name="amount"]');
  const rate = page.getByLabel('GST rate (%)', { exact: true });
  const value = (key: string) => page.locator('[data-gst-value="' + key + '"]');
  await expect(value('total')).toHaveText('₹1,180.00');
  await expect(value('central')).toHaveText('₹90.00');
  await page.getByLabel('Supply type').selectOption('interstate');
  await expect(value('integrated')).toHaveText('₹180.00');
  await expect(value('central')).toBeHidden();
  await page.getByText('Remove GST', { exact: true }).first().click();
  await amount.fill('1,180');
  await expect(value('base')).toHaveText('₹1,000.00');
  await page.getByLabel('Supply type').selectOption('territory');
  await expect(page.getByText('UTGST', { exact: true })).toBeVisible();
  await amount.fill('0.05');
  await page.getByText('Add GST', { exact: true }).first().click();
  await expect(value('tax')).toHaveText('₹0.01');
  await expect(value('central')).toHaveText('₹0.00');
  await expect(value('regional')).toHaveText('₹0.01');
  await rate.fill('0');
  await expect(value('tax')).toHaveText('₹0.00');
  await amount.fill('-1');
  await expect(page.locator('#gst-error')).toBeVisible();
  await expect(value('total')).toHaveText('—');
  await page.getByRole('button', { name: 'Reset example' }).click();
  await expect(value('total')).toHaveText('₹1,180.00');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
});

test('industry sections animate on entry and scroll while respecting reduced motion', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/solutions/retail-wholesale/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('animation-name', 'atlas-enter');
  const benefits = page.getByRole('heading', { name: 'What Atlas OS helps you manage' });
  await expect(benefits).toHaveClass(/atlas-pending/);
  await benefits.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(benefits).toHaveClass(/atlas-revealed/);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(benefits).toHaveCSS('animation-name', 'none');
  await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('animation-name', 'none');
});

test('Resources opens full width and Atlas Calculators has nine working destinations', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const header = page.locator('#site-header');
  const resources = header.getByRole('button', { name: 'Resources', exact: true });
  await resources.hover();
  const panel = header.locator('#resources-panel');
  await expect(panel.getByRole('heading', { name: 'Tools & templates' })).toBeVisible();
  expect((await panel.boundingBox())?.width).toBe((await header.boundingBox())?.width);
  await panel.getByRole('link', { name: 'Atlas Calculators' }).click();
  await expect(page).toHaveURL(/\/calculators\/$/);
  const paths = await page.locator('#calculators a').evaluateAll(links => links.map(link => link.getAttribute('href')));
  expect(paths).toHaveLength(9);
  for (const path of paths) {
    expect((await page.goto(path!))?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  }
});

test('Resources opens on mobile and income tax estimates respect the new-regime rebate and relief', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Open Navigation Menu' }).click();
  const drawer = page.locator('#mobile-nav-menu');
  await drawer.locator('summary').filter({ hasText: /^Resources$/ }).click();
  await drawer.getByRole('link', { name: 'Atlas Calculators' }).click();
  await page.locator('#calculators').getByRole('link', { name: /Income Tax Calculator/ }).click();
  const results = page.getByRole('region', { name: 'Calculator result' });
  await expect(results).toContainText('₹1,17,000.00');
  const year = page.getByLabel('Tax year');
  await expect(year).toHaveValue('2026–27');
  for (const option of ['2026–27', '2025–26']) {
    await year.selectOption(option);
    await page.getByLabel('New regime taxable income (₹)').fill('12,00,000');
    await expect(results.getByText('₹0.00', { exact: true }).first()).toBeVisible();
    await page.getByLabel('New regime taxable income (₹)').fill('12,10,000');
    await expect(results).toContainText('₹10,400.00');
    await expect(page.getByRole('link', { name: 'Official guidance for ' + option })).toBeVisible();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
});

test('business calculator results follow edits and accept grouped amounts', async ({ page }) => {
  await page.goto('/calculators/profit-margin/');
  const sellingPrice = page.getByLabel('Selling price (₹)');
  const result = page.getByRole('region', { name: 'Calculator result' });
  await expect(result).toContainText('20.00%');
  await sellingPrice.fill('1,600.00');
  await expect(result).toContainText('50.00%');
  await sellingPrice.fill('1,6,00');
  await expect(page.getByRole('alert')).toContainText('Enter a non-negative number');
  await expect(result).not.toContainText('50.00%');
  await sellingPrice.fill('1,60,000.00');
  await expect(page.getByRole('alert')).toBeHidden();
  await expect(result).toContainText('99.50%');

  await page.goto('/calculators/gstin-check/');
  const gstin = page.getByLabel('Vendor GSTIN');
  await gstin.fill('27ABCDE1234F1Z5');
  await page.getByRole('button', { name: 'Check format' }).click();
  await expect(result).toContainText('Matches the standard format');
  await gstin.fill('WRONG');
  await expect(result).toContainText('Enter the GSTIN and select Check format.');
});

test('the e-way bill worksheet prints the entered details as working notes', async ({ page }) => {
  await page.goto('/calculators/eway-bill-template/');
  await page.getByLabel('Invoice / challan number').fill('INV-42');
  await page.getByLabel('Goods, HSN codes, quantities and values').fill('Sample shipment');
  await page.evaluate(() => { window.print = () => window.dispatchEvent(new Event('beforeprint')); });
  await page.getByRole('button', { name: 'Print worksheet' }).click();
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#worksheet-print')).toContainText('INV-42');
  await expect(page.locator('#worksheet-print')).toContainText('Sample shipment');
  await expect(page.locator('#site-header')).toBeHidden();
});

test('shared breadcrumbs show the current location and link back through parents', async ({ page }) => {
  for (const [path, trail] of [
    ['/pricing/', ['Home', 'Pricing']],
    ['/solutions/electrical/', ['Home', 'Industries', 'Electrical Distributors']],
    ['/gst-calculator/', ['Home', 'Resources', 'Atlas Calculators', 'GST Calculator']],
    ['/calculators/emi/', ['Home', 'Resources', 'Atlas Calculators', 'EMI Calculator']],
  ] as const) {
    await page.goto(path);
    const breadcrumb = page.getByRole('navigation', { name: 'Breadcrumb' });
    await expect(breadcrumb).toHaveCount(1);
    await expect(breadcrumb.getByRole('listitem')).toHaveText([...trail]);
    await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText(trail.at(-1)!);
  }
});

test('back to top appears after scrolling and returns focus to the top', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/resources/');
  const top = page.getByRole('button', { name: 'Back to top' });
  await expect(top).toBeHidden();
  await page.goto('/');
  await page.evaluate(() => window.scrollTo({ top: 900, behavior: 'instant' }));
  await expect(top).toBeVisible();
  await top.click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page.locator('#site-top')).toBeFocused();
});

test('invoice formats are discoverable and download three real files', async ({ page, request }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Resources' }).hover();
  await page.locator('#resources-panel').getByRole('link', { name: 'Invoice Formats' }).click();
  await page.getByRole('link', { name: /Hotel.*View format/i }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Hotel invoice format' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Invoice Formats' })).toBeVisible();
  await expect(page.getByRole('row', { name: /Room accommodation/ })).toContainText('2 nights');
  await expect(page.getByText('₹6,536.00')).toBeVisible();
  for (const [format, magic] of [['Word', 'PK'], ['Excel', 'PK'], ['PDF', '%PDF']]) {
    const link = page.getByRole('link', { name: new RegExp('Download ' + format) });
    await expect(link).toHaveAttribute('download', '');
    const file = await request.get((await link.getAttribute('href'))!);
    expect(file.ok()).toBeTruthy();
    expect((await file.body()).subarray(0, magic.length).toString()).toBe(magic);
  }
  await page.getByRole('link', { name: 'Check e-invoice and e-way bill requirements' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'GST e-invoice and e-way bill' })).toBeVisible();
});

test('motion hero remains readable with reduced motion and mobile footer clears floating controls', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/');
  await expect(page.locator('[data-motion-hero] h1')).toHaveText('Your daily business.One clear workspace.');
  expect(await page.locator('[data-hero-line]').first().evaluate(el=>getComputedStyle(el).transform)).toBe('none');
  await page.locator('footer').evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const social = page.getByRole('navigation', { name: 'Atlas OS social links' });
  const back = page.getByRole('button', { name: 'Back to top' });
  const socialBox = (await social.boundingBox())!;
  const backBox = (await back.boundingBox())!;
  expect(socialBox.x + socialBox.width).toBeLessThanOrEqual(backBox.x);
  await expect(social.getByRole('link', { name: /LinkedIn/ })).toBeVisible();
  await back.click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
});

test('all industries open online workspaces without installers or shortcut exports',async({page})=>{
 test.setTimeout(90000);
 for(const [id,tool] of Object.entries(INDUSTRY_TOOLS)){
  await page.goto('/workspaces/'+id+'/');
  await expect(page.getByRole('heading',{level:1})).toContainText(tool.name);
  await expect(page.getByRole('region',{name:'Workspace preview'})).toContainText(tool.tasks[0].label);
  await expect(page.getByRole('link',{name:'Open in browser'})).toHaveAttribute('href',new RegExp('[?&]tool='+id+(id==='company'?'&portal=owner':'')+'#/$'));
  await expect(page.getByRole('link',{name:'Install Atlas OS',exact:true})).toHaveCount(0);
  await expect(page.locator('a[download]')).toHaveCount(0);
 }
});

test('school solution describes student workflows and defaults to a school enquiry', async ({ page }) => {
  await page.goto('/solutions/school/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('school administrators');
  await expect(page.locator('#comparison').getByText('Student register', {exact: true})).toBeVisible();
  await expect(page.getByText('Stock lookup', {exact: true})).toHaveCount(0);
  await expect(page.locator('select[name="industry"], #industry')).toHaveValue('school');
  await expect(page.locator('select[name="primaryRequirement"], #primaryRequirement')).toHaveValue('school_management');
  await page.getByText('Are exams and parent portals included?', {exact: true}).click();
  await expect(page.getByText('Timetables, homework, examinations, report cards and parent/student portals are future phases.', {exact: false})).toBeVisible();
});


test('portal sign-in directory separates product and role entry links without mobile overflow', async ({page})=>{
 await page.goto('/login/');
 await expect(page.getByRole('heading',{level:1,name:'Your workspace. Your own sign-in.'})).toBeVisible();
 const school=page.locator('main section').filter({has:page.getByRole('heading',{name:'School Management',exact:true})});
 await expect(school.getByRole('link',{name:'School sign in',exact:true})).toHaveAttribute('href',/tool=school&portal=workspace#\/school$/);
 await school.getByText('Parent or student access').click();
 await expect(school.getByRole('link',{name:'Parent sign in',exact:true})).toHaveAttribute('href',/tool=school&portal=parent#\/school$/);
 await expect(school.getByRole('link',{name:'Teacher sign in',exact:true})).toHaveCount(0);
 await expect(page.locator('main h2')).toHaveCount(4);
 await page.getByLabel('Business type').selectOption({label:'Flower Business'});
 await expect(page.getByRole('link',{name:'ERP sign in',exact:true})).toHaveAttribute('href',/tool=flowers&portal=workspace/);
 await expect(page.getByRole('link',{name:'Company sign in',exact:true})).toHaveAttribute('href','/company/login/');
 await page.setViewportSize({width:390,height:844});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});


test('hero copy shares one font scale and industry icons respect motion preferences',async({page},testInfo)=>{
 await page.setViewportSize({width:1920,height:1080});await page.goto('/');
 await expect(page.locator('[data-motion-hero] h1')).toBeVisible();
 expect(await page.locator('.hero-workflow-card').count()).toBe(3);
 const sizes=await page.locator('[data-hero-line]').evaluateAll(els=>els.map(el=>getComputedStyle(el).fontSize));expect(sizes[0]).toBe(sizes[1]);
 await page.getByRole('button',{name:'Industries',exact:true}).click();const panel=page.locator('#industries-panel');
 const icons=panel.locator('.industry-icon svg');await expect(icons).toHaveCount(INDUSTRY_NAVIGATION.length);
 const names=await icons.evaluateAll(elements=>elements.map(element=>getComputedStyle(element).animationName));expect(new Set(names).size).toBe(INDUSTRY_NAVIGATION.length);expect(names.every(name=>name.includes('industry-'))).toBe(true);
 await expect(panel.getByRole('list',{name:'Atlas workflow features'}).getByRole('link')).toHaveCount(8);
 await page.screenshot({path:testInfo.outputPath('industry-menu-desktop.png')});
 await page.emulateMedia({reducedMotion:'reduce'});expect(await icons.evaluateAll(elements=>elements.every(element=>getComputedStyle(element).animationName==='none'))).toBe(true);
 await page.keyboard.press('Escape');await expect(page.locator('[data-motion-hero] h1')).toBeVisible();
 await page.screenshot({path:testInfo.outputPath('hero-desktop.png')});
 await page.setViewportSize({width:390,height:844});await page.reload();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:testInfo.outputPath('hero-mobile.png')});
});

test('pricing switches exact annual totals and keeps scope explicit',async({page},testInfo)=>{
 await page.goto('/pricing');
 const sprout=page.locator('#starter');const stride=page.locator('#professional');
 await expect(sprout.getByText('₹499',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:/Yearly/}).click();
 await expect(sprout.getByText('₹4,990',{exact:true})).toBeVisible();
 await expect(stride.getByText('₹9,990',{exact:true})).toBeVisible();
 await expect(sprout).toContainText('save ₹998 per year');
 await expect(stride).toContainText('save ₹1,998 per year');
 await expect(sprout.getByText('₹499',{exact:true})).toBeHidden();
 await expect(page.getByRole('button',{name:/Yearly/})).toHaveAttribute('aria-pressed','true');
 await expect(page.getByRole('table')).toContainText('Live GST filing, IRN or e-way bill registration');
 await page.getByRole('button',{name:'Monthly',exact:true}).click();
 await expect(sprout.getByText('₹499',{exact:true})).toBeVisible();
 await page.screenshot({path:testInfo.outputPath('pricing-desktop.png'),fullPage:true});
 await page.setViewportSize({width:390,height:844});
 await page.screenshot({path:testInfo.outputPath('pricing-mobile.png'),fullPage:true});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});


test('company portal is listed with dedicated sign-in entries and mobile layout',async({page})=>{
 await page.setViewportSize({width:1440,height:1000});await page.goto('/');await page.getByRole('button',{name:'Industries',exact:true}).click();const menu=page.locator('#industries-panel');await expect(menu.getByRole('link',{name:'Atlas People — Company Portal',exact:true})).toHaveAttribute('href','/company/');await menu.getByRole('link',{name:'Atlas People — Company Portal',exact:true}).click();
 await expect(page.getByRole('heading',{name:'One company portal. Four included roles.'})).toBeVisible();
 await expect(page.locator('#company-pricing')).toContainText('No separate portal fees');
 await expect(page.locator('#company-portals article')).toHaveCount(4);
 await expect(page.getByRole('heading',{level:1})).toContainText('Atlas People.');await expect(page.getByText('Online only. A separate company workspace and subscription. No ERP purchase is required.')).toBeVisible();
 for(const [name,id] of [['Owner / CEO','owner'],['HR','hr'],['Team Lead','team_lead'],['Employee','employee']]){const url=new URL(await page.getByRole('link',{name:'Open '+name+' Portal',exact:true}).getAttribute('href')||'');expect(url.hostname).toBe('atlas-os-8328y-people.web.app');expect(url.searchParams.get('tool')).toBe('company');expect(url.searchParams.get('portal')).toBe(id);expect(url.hash).toBe('#/people');}
 await page.setViewportSize({width:390,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.getByRole('link',{name:'Request a company demo',exact:true}).click();await expect(page.getByRole('dialog').getByLabel('Business type')).toHaveValue('company_workforce');await expect(page.getByRole('dialog').locator('select[id$=primaryRequirement]')).toHaveValue('people_payroll');
});
test('industry pages explain the separate company subscription',async({page})=>{await page.goto('/workspaces/ice-cream-stalls/');await expect(page.getByRole('heading',{name:'Need a company workforce portal?'})).toBeVisible();await expect(page.getByText(/an ERP or school subscription does not automatically include it/)).toBeVisible();await page.goto('/solutions/grocery/');await expect(page.getByRole('heading',{name:'A separate company portal for your workforce'})).toBeVisible();});

test('customer account keeps selected billing and People separate', async ({ page }) => {
 await page.goto('/pricing/');
 const sprout=page.locator('#starter');
 const saved=sprout.getByRole('link',{name:'Save this plan in My Atlas'});
 await expect(saved).toBeVisible();
 let url=new URL((await saved.getAttribute('href'))!);
 expect(url.pathname).toBe('/account/');expect(url.searchParams.get('plan')).toBe('starter');expect(url.searchParams.get('billing')).toBe('monthly');
 await page.getByRole('button',{name:/Yearly/}).click();
 url=new URL((await saved.getAttribute('href'))!);expect(url.searchParams.get('billing')).toBe('yearly');
 await page.goto('/company/');
 const company=new URL((await page.getByRole('link',{name:'Save an Atlas People enquiry in My Atlas'}).getAttribute('href'))!);
 expect(company.searchParams.get('product')).toBe('company');expect(company.searchParams.get('plan')).toBe('people-quote');
 await page.goto('/login/');await expect(page.getByRole('link',{name:'Open My Atlas customer account'})).toBeVisible();
 await expect(page.getByText(/Uses its own company subscription and dedicated sign-in/)).toBeVisible();
});

test('AI pricing separates basic, recommended and advanced plans honestly', async ({ page }) => {
 await page.goto('/pricing/');
 await expect(page.locator('#starter')).toContainText('AI assistance not included');
 await expect(page.locator('#professional')).toContainText('100 questions per organization per calendar month');
 await expect(page.locator('#professional')).toContainText('Recommended');
 await expect(page.locator('#enterprise-network')).toContainText('no fixed monthly question allowance');
 await expect(page.locator('#enterprise-network')).toContainText('possible duplicate-payment review');
 await expect(page.locator('.pricing-note')).toContainText('School and Atlas People are separately scoped');
 await page.getByRole('button',{name:/Yearly/}).click();
 await expect(page.locator('#professional')).toContainText('100 questions per organization per calendar month');
});

test('People has a separate login, trial and monthly yearly lifetime pricing',async({page})=>{
 await page.goto('/company/');const plans=page.locator('#company-pricing');
 await expect(plans).toContainText('Two calendar months free');await expect(plans).toContainText('₹799');await expect(plans).toContainText('₹7,990');await expect(plans).toContainText('₹29,990');await expect(plans).toContainText('25 staff records');await expect(plans).toContainText('operating lifetime');
 await page.getByRole('link',{name:'Separate Atlas People login'}).click();await expect(page).toHaveURL(/company\/login/);
 for(const label of ['Owner / CEO','HR','Team Lead','Employee']){const link=page.getByRole('link',{name:label+' sign in',exact:true});const url=new URL((await link.getAttribute('href'))!);expect(url.searchParams.get('tool')).toBe('company');expect(url.hostname).toBe('atlas-os-8328y-people.web.app');}
 await page.setViewportSize({width:390,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('static company login preserves the selected lifetime term in each portal link',async({page})=>{
 await page.goto('/company/login/?cycle=lifetime');
 for(const label of ['Owner / CEO','HR','Team Lead','Employee']){
  const url=new URL((await page.getByRole('link',{name:label+' sign in',exact:true}).getAttribute('href'))!);
  expect(url.searchParams.get('billing_cycle')).toBe('lifetime');
 }
 await page.goto('/company/login/?cycle=unlimited');
 const url=new URL((await page.getByRole('link',{name:'Owner / CEO sign in',exact:true}).getAttribute('href'))!);expect(url.searchParams.has('billing_cycle')).toBe(false);
});

test('Flower Business appears in the menu and has an honest online workspace on mobile', async ({ page }, testInfo) => {
  await page.setViewportSize({width:1440,height:950});await page.goto('/');
  await page.getByRole('button',{name:'Industries',exact:true}).hover();
  const flower=page.locator('.industry-links a[data-industry="flowers-nursery"]').first();
  await expect(flower).toBeVisible();await expect(flower).toHaveAttribute('href','/flowers-nursery/');
  await flower.click();await expect(page).toHaveURL(/\/flowers-nursery\//);
  await page.getByRole('link',{name:'Explore Flower Business',exact:true}).click();await expect(page).toHaveURL(/\/workspaces\/flowers\//);
  await expect(page.getByRole('heading',{level:1})).toContainText('Flower');
  await page.goto('/solutions/flowers/');await expect(page.getByRole('heading',{level:1})).toContainText(/flower/i);
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
  await page.screenshot({path:testInfo.outputPath('flower-industry-mobile.png'),fullPage:true});
});

test('Flowers & Nursery offers separate mobile workspaces and preselects nursery enquiries', async ({ page }, testInfo) => {
 await page.setViewportSize({width:390,height:844});await page.goto('/flowers-nursery/');
 await expect(page.getByRole('link',{name:'Explore Flower Business',exact:true})).toHaveAttribute('href','/workspaces/flowers/');
 await page.getByRole('link',{name:'Explore Plant Nursery',exact:true}).click();
 await expect(page).toHaveURL(/\/workspaces\/nursery\//);
 await expect(page.getByRole('heading',{level:1})).toContainText('Nursery');
 await page.goto('/solutions/nursery/');await expect(page.getByRole('heading',{level:1})).toContainText(/nurseries/i);
 const business=page.getByLabel('Business type');if(await business.count())await expect(business).toHaveValue('nursery');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
 await page.goto('/flowers-nursery/');await page.screenshot({path:testInfo.outputPath('flowers-nursery-mobile.png'),fullPage:true});
});

test('redesigned pricing carries each plan and billing period into its demo form',async({page})=>{
 for(const yearly of [false,true]){
  await page.goto('/pricing/');
  if(yearly)await page.getByRole('button',{name:/Yearly/}).click();
  for(const [id,name] of [['starter','Atlas Sprout'],['professional','Atlas Stride'],['enterprise-network','Atlas Summit']]){
   await page.locator('#'+id).getByRole('link',{name:name,exact:true}).click();
   const dialog=page.getByRole('dialog');await expect(dialog).toBeVisible();
   await expect(dialog.getByRole('region',{name:'Selected plan'})).toContainText(name);
   await expect(dialog).toContainText(yearly?'Yearly billing':'Monthly billing');
   await page.keyboard.press('Escape');
  }
 }
 await page.goto('/request-demo?industry=school&tier=professional&billing=yearly');await expect(page.getByLabel('Business type')).toHaveValue('school');await expect(page.getByRole('region',{name:'Selected plan'})).toContainText('Atlas Stride');
 await page.goto('/company/');await page.locator('#company-pricing article').nth(2).getByRole('link',{name:'Discuss this company plan'}).click();
 const dialog=page.getByRole('dialog');await expect(dialog).toContainText('Atlas People Orbit');await expect(dialog).toContainText('Lifetime access');await expect(dialog.getByLabel('Business type')).toHaveValue('company_workforce');
});

test('footer stays compact and walkthrough CTA remains readable on phones',async({page})=>{
 await page.goto('/contact/');
 const columns=page.locator('footer .footer-heading');expect(await columns.count()).toBe(4);
 for(const heading of await columns.all())expect(await heading.locator('..').locator('li').count()).toBeLessThanOrEqual(6);
 await expect(page.locator('footer').getByRole('link',{name:'Explore all industries'})).toBeVisible();
 const cta=page.getByRole('link',{name:'Book Live Walkthrough'});await cta.scrollIntoViewIfNeeded();
 const colors=await cta.evaluate(el=>({color:getComputedStyle(el).color,background:getComputedStyle(el).backgroundColor}));expect(colors.color).not.toBe(colors.background);expect(colors.color).not.toBe('rgb(255, 255, 255)');
 await page.setViewportSize({width:390,height:844});await cta.scrollIntoViewIfNeeded();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await cta.click();await expect(page.getByRole('dialog').getByLabel('Full name')).toBeVisible();
});

test('sample workspace updates stock, payments and downloads an honest report',async({page})=>{
 await page.goto('/');const preview=page.locator('.atlas-workbench');await preview.scrollIntoViewIfNeeded();
 await preview.getByRole('button',{name:'Multi-UOM Inventory'}).click();
 await preview.getByRole('button',{name:'Try reserving 1 coil'}).click();await expect(preview.getByText('5 reserved · 23 available')).toBeVisible();
 await preview.getByRole('button',{name:'Reset reservation'}).click();await expect(preview.getByText('4 reserved · 24 available')).toBeVisible();
 await preview.getByRole('button',{name:'Customer Receivables'}).click();await preview.getByRole('button',{name:'Try a ₹2,000 payment'}).click();await expect(preview.getByText('Sample balance updated to ₹1,800')).toBeVisible();
 await preview.getByRole('button',{name:'1-Click Excel Exports'}).click();const downloading=page.waitForEvent('download');await preview.getByRole('button',{name:'Download sample CSV'}).click();expect((await downloading).suggestedFilename()).toBe('atlas-sample-sales.csv');
});

test('product storytelling explains one company portal with four included roles',async({page})=>{
 await page.goto('/');const section=page.locator('.product-stories');await section.scrollIntoViewIfNeeded();await section.getByRole('button',{name:'Atlas People'}).click();await expect(section.getByText(/no separate portal fees/)).toBeVisible();for(const role of ['Owner / CEO','HR','Team Lead','Employee']) await expect(section.locator('.story-roles').getByText(role,{exact:true})).toBeVisible();await section.getByRole('button',{name:'School Management'}).click();await expect(section.locator('.story-app li').filter({hasText:'Student register'})).toBeVisible();
});

test('strong wheel gestures advance one chapter and reduced motion retains native scroll',async({page})=>{
 await page.setViewportSize({width:1440,height:1100});await page.goto('/');await page.waitForTimeout(2000);
 const start=await page.locator('#daily-workflow').evaluate(el=>el.getBoundingClientRect().top+scrollY-(document.querySelector('header')?.getBoundingClientRect().height||80));
 await page.evaluate(y=>window.scrollTo({top:y,behavior:'instant'}),start);await page.mouse.move(700,500);await page.mouse.wheel(0,1600);await page.waitForTimeout(1200);
 const supplier=await page.locator('.supplier-section').boundingBox();expect(Math.abs(supplier!.y-(await page.locator('header').first().boundingBox())!.height)).toBeLessThan(8);
 await page.emulateMedia({reducedMotion:'reduce'});const before=await page.evaluate(()=>scrollY);await page.mouse.wheel(0,100);await page.waitForTimeout(250);const after=await page.evaluate(()=>scrollY);expect(after-before).toBeGreaterThan(20);expect(after-before).toBeLessThan(300);
});


test('a large wheel gesture cannot skip the next chapter on a short screen',async({page})=>{
 await page.setViewportSize({width:1280,height:650});await page.goto('/');await page.waitForTimeout(2100);await page.mouse.move(600,400);
 await page.mouse.wheel(0,5000);await page.waitForTimeout(1200);
 const y=await page.locator('#daily-workflow').evaluate(el=>el.getBoundingClientRect().top);const header=(await page.locator('header').first().boundingBox())!.height;expect(Math.abs(y-header)).toBeLessThan(8);
 await page.mouse.wheel(0,5000);await page.waitForTimeout(1200);expect(Math.abs((await page.locator('.supplier-section').boundingBox())!.y-header)).toBeLessThan(8);
});
