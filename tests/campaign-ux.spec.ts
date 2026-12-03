import {test,expect} from '@playwright/test';
test.beforeEach(async({page})=>{await page.goto('/?campaign-fixture');});
test('campaign review, persistence feedback, details and revision lifecycle',async({page})=>{
 await page.getByRole('button',{name:'New voucher'}).click();await page.getByLabel('Voucher code').fill('UX_TEST');
 await page.getByLabel('Message',{exact:false}).fill('Test message');
 await page.getByRole('button',{name:'Review draft'}).click();
 const dialog=page.getByRole('dialog');await expect(dialog).toBeVisible();await expect(dialog.getByText('Test message')).toBeVisible();
 await dialog.getByRole('button',{name:'Save administrative draft'}).click();
 await expect(page.getByRole('status').filter({hasText:'Draft saved. No game delivery.'})).toBeVisible();
 const row=page.getByRole('row').filter({hasText:'UX_TEST'});await expect(row).toBeVisible();await row.getByRole('button',{name:'Mark ready'}).click();
 await dialog.getByRole('button',{name:'Confirm ready'}).click();
 await expect(row.getByText('Ready',{exact:true})).toBeVisible();
 await row.getByRole('button',{name:'Details'}).click();await expect(dialog.getByText('Revision history')).toBeVisible();await expect(dialog.getByText('create',{exact:true})).toBeVisible();
 await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);
 await row.getByRole('button',{name:'Cancel draft'}).click();await dialog.getByRole('button',{name:'Confirm cancellation'}).click();
 await expect(row.getByText('Cancelled',{exact:true})).toBeVisible();
 await page.getByLabel('Filter status').selectOption('ready');await expect(row).toHaveCount(0);
 await page.getByRole('navigation').getByRole('button',{name:'Audit logs'}).click();await page.getByRole('button',{name:'Load / refresh history'}).click();
 await expect(page.getByRole('row').filter({hasText:'UX_TEST'})).toHaveCount(3);
});
test('individual reward form validates audience and preserves review on storage failure',async({page})=>{
 await page.getByRole('navigation').getByRole('button',{name:'Rewards'}).click();
 await page.getByRole('button',{name:'New reward'}).click();await page.getByLabel('Title',{exact:true}).fill('FAIL_TEST');await page.getByLabel('Audience').selectOption('individual');await page.getByLabel('Player email').fill('player@example.invalid');
 await page.getByLabel('Resource').selectOption('energy');await page.getByLabel('Amount',{exact:true}).fill('10');await page.getByLabel('Inform Player').uncheck();
 await page.getByRole('button',{name:'Review draft'}).click();const d=page.getByRole('dialog');await expect(d.getByText('10 energy')).toBeVisible();await d.getByRole('button',{name:'Save administrative draft'}).click();await expect(d.getByRole('alert')).toContainText('Simulated storage failure');await expect(d.getByRole('button',{name:'Save administrative draft'})).toBeEnabled();await d.getByRole('button',{name:'Close dialog'}).click();await expect(page.getByLabel('Title',{exact:true})).toHaveValue('FAIL_TEST');
});
test('mobile campaign dialog stays inside viewport',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.getByRole('button',{name:'New voucher'}).click();await page.getByLabel('Voucher code').fill('MOBILE_TEST');await page.getByLabel('Inform Player').uncheck();await page.getByRole('button',{name:'Review draft'}).click();
 const d=page.getByRole('dialog');await expect(d).toBeVisible();const box=await d.boundingBox();expect(box!.x).toBeGreaterThanOrEqual(0);expect(box!.x+box!.width).toBeLessThanOrEqual(390);expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
