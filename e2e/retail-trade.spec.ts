import {test,expect} from './workspace-fixture';

test('pharmacy batch profile and barcode search persist in its isolated mobile demo',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('/?tool=pharmacy#/retail-desk');
 await expect(page.getByRole('heading',{name:'Pharmacy Retail & Distribution',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Edit batch / pack'}).first().click();const dialog=page.getByRole('dialog',{name:'Batch & pack profile'});
 await dialog.getByLabel('Batch reference',{exact:false}).fill('DEMO-PHARM-29');await dialog.getByLabel('Manufacturer',{exact:false}).fill('Demonstration manufacturer');await dialog.getByLabel('Barcode reference').fill('DEMO-BARCODE-29');
 await dialog.getByLabel('Expiry date',{exact:false}).fill('2030-12-31');await dialog.getByLabel(/MRP inclusive of tax/).fill('120');await dialog.getByLabel('Medicine schedule — verified from label',{exact:false}).selectOption('H1');await dialog.getByRole('button',{name:'Save product profile'}).click();await expect(dialog).toBeHidden();
 await page.getByLabel('Search SKU, name, barcode or batch',{exact:false}).fill('DEMO-BARCODE-29');await page.getByRole('button',{name:'Find products',exact:true}).click();await expect(page.getByText(/DEMO-PHARM-29/)).toBeVisible();await page.reload();await expect(page.getByText(/DEMO-PHARM-29/)).toBeVisible();
 await page.getByRole('button',{name:'Retail / wholesale billing'}).click();await expect(page.getByRole('button',{name:'Issue reviewed invoice'})).toBeDisabled();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.goto('/?tool=grocery#/retail-desk');await expect(page.getByRole('heading',{name:'Grocery Retail & Distribution',exact:true})).toBeVisible();await expect(page.getByText(/DEMO-PHARM-29/)).toHaveCount(0);
});

test('grocery profile exposes pack and perishable stock controls without medicine fields',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('/?tool=grocery#/retail-desk');await page.getByRole('button',{name:'Edit batch / pack'}).first().click();const dialog=page.getByRole('dialog',{name:'Batch & pack profile'});
 await expect(dialog.getByLabel('Medicine schedule — verified from label',{exact:false})).toHaveCount(0);await dialog.getByLabel('Batch reference').fill('DEMO-GROCERY-29');await dialog.getByLabel('Base units per pack (reference)',{exact:false}).fill('5');await dialog.getByLabel('Expiry-controlled / perishable').check();await dialog.getByLabel('Expiry date').fill('2030-12-31');await dialog.getByRole('button',{name:'Save product profile'}).click();await expect(dialog).toBeHidden();await expect(page.getByText(/DEMO-GROCERY-29/)).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
