import {openNavigationGroup} from './navigation';
import { expect, test } from './workspace-fixture';
import { INDUSTRY_TOOLS, isSpecialtyToolId } from '../src/lib/industry-tools';

test('each industry link opens its own dashboard and keeps specialised modules in the correct tool', async ({ page }) => {
  test.setTimeout(90000); // This directory test visits all industry workspaces, not a single screen.
  await page.addInitScript(() => localStorage.setItem('atlas_auth_mode_v2', 'demo'));
  for (const [id, tool] of Object.entries(INDUSTRY_TOOLS)) {
    await page.goto('/?tool=' + id + '#/');
    if(id==='company'){await expect(page.getByRole('heading',{name:'Atlas People — Company Portal',exact:true})).toBeVisible();await expect(page.getByRole('complementary').getByRole('link',{name:'Sales Orders',exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:'Quick Create',exact:true})).toHaveCount(0);continue;}
    if (id === 'school') {
      await expect(page.getByRole('heading', { name: 'School Management', exact: true })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'School workspace preview' })).toBeVisible();
      await expect(page.getByRole('complementary').getByRole('link', { name: 'Sales Orders', exact: true })).toHaveCount(0);
      await expect(page.getByRole('complementary').getByRole('link', { name: 'School Management', exact: true })).toBeVisible();
      continue;
    }
    await expect(page.getByRole('heading', { name: tool.headline })).toBeVisible();
    if (isSpecialtyToolId(id)) {
      await page.getByText('Activity overview',{exact:true}).click();
      await expect(page.getByRole('region', {name: /open print jobs by due date|stock received and sold|committed and dispatched/i})).toBeVisible();
    } else {
      const workflows = page.getByRole('region', { name: id === 'small-business' ? 'Shop essentials' : 'Daily workflows' });
      for (const task of tool.tasks) await expect(workflows.getByRole('button', { name: new RegExp('^' + task.label, 'i') })).toBeVisible();
    }
    const sidebar = page.getByRole('complementary');
    await openNavigationGroup(page,'Sales');
    if (id === 'ice-cream-stalls' || id === 'ice-cream-distribution')
      await expect(sidebar.getByRole('link', { name: 'Customers', exact: true })).toHaveCount(id === 'ice-cream-stalls' ? 0 : 1);
    await expect(sidebar.getByRole('link', { name: 'Counter Shift' })).toHaveCount(['retail-wholesale','grocery'].includes(id) ? 1 : 0);
    await expect(sidebar.getByRole('link', { name: 'E-commerce Orders' })).toHaveCount(id === 'ecommerce' ? 1 : 0);
  }
  await page.goto('/?tool=ecommerce#/pos');
  await expect(page.getByRole('heading', { name: INDUSTRY_TOOLS.ecommerce.headline })).toBeVisible();
  await page.getByRole('button', { name: 'New Online Order', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Create Online Order' })).toBeVisible();
  await page.goto('/?tool=retail-wholesale#/ecommerce');
  await expect(page.getByRole('heading', { name: INDUSTRY_TOOLS['retail-wholesale'].headline })).toBeVisible();
  await page.getByRole('button', { name: 'Open Retail Counter', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Retail Counter', exact: true })).toBeVisible();
});

test('the electrical workspace fits a phone and closes navigation after a link is selected', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('atlas_auth_mode_v2', 'demo'));
  await page.goto('/?tool=electrical#/');

  const heading = page.getByRole('heading', { name: INDUSTRY_TOOLS.electrical.headline });
  await expect(heading).toBeVisible();
  await expect(page.getByRole('button', { name: 'New Quotation', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'ATLAS AI', exact: true })).toBeVisible();
  expect(await heading.evaluate((element) => {
    const banner = element.closest('header');
    const width = banner?.getBoundingClientRect().width ?? 0;
    return width > 0 && width <= document.documentElement.clientWidth;
  })).toBe(true);

  const navigation = page.getByRole('navigation', { name: 'Workspace navigation' });
  const openMenu = page.getByRole('button', { name: 'Open navigation menu' });
  await expect(navigation).toBeHidden();
  await openMenu.click();
  await expect(navigation.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');
  await openNavigationGroup(page,'Sales');
  await navigation.getByRole('link', { name: 'Quotations', exact: true }).click();
  await expect(page).toHaveURL(/#\/quotations$/);
  await expect(navigation).toBeHidden();
});

test('new trading workspaces open their real task screens and preserve the product entry',async({page})=>{
 await page.addInitScript(()=>localStorage.setItem('atlas_auth_mode_v2','demo'));
 for(const id of ['stationery','computer-hardware','furniture','fmcg'] as const){
  const tool=INDUSTRY_TOOLS[id];
  for(const task of tool.tasks){
   await page.goto('/?tool='+id+'#/');
   const workflows=page.getByRole('region',{name:'Daily workflows'});
   await workflows.getByRole('button',{name:new RegExp('^'+task.label,'i')}).click();
   await expect(page).toHaveURL(new RegExp('tool='+id+'.*#'+task.path+'$'));
   await expect(page.getByRole('main')).toBeVisible();
   await expect(page.getByRole('heading',{name:tool.headline})).toHaveCount(0);
  }
 }
});
