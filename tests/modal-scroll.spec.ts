import {test,expect} from '@playwright/test';
test('background stays fixed while scrolling modal and backdrop; scroll and focus restore',async({page})=>{
 await page.setViewportSize({width:1280,height:650});await page.goto('/?modal-fixture');
 const trigger=page.getByRole('button',{name:'Open player'});await trigger.scrollIntoViewIfNeeded();const start=await page.evaluate(()=>window.scrollY);expect(start).toBeGreaterThan(0);await trigger.click();
 const modal=page.getByRole('dialog',{name:'Player details'}),body=modal.locator('.modal-body');await expect(modal).toBeVisible();await expect(page.locator('html')).toHaveClass(/modal-scroll-lock/);
 await body.hover();await page.mouse.wheel(0,1000);await expect.poll(()=>body.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
 await body.evaluate(el=>el.scrollTop=el.scrollHeight);await page.mouse.wheel(0,1200);await page.mouse.move(4,4);await page.mouse.wheel(0,1000);
 expect(await page.evaluate(()=>window.scrollY)).toBe(start);
 await expect(modal.getByRole('button',{name:'Close dialog'})).toBeInViewport();
 await modal.getByRole('button',{name:'Close dialog'}).click();await expect(modal).toHaveCount(0);await expect(page.locator('html')).not.toHaveClass(/modal-scroll-lock/);await expect(trigger).toBeFocused();expect(await page.evaluate(()=>window.scrollY)).toBe(start);
 await page.mouse.move(100,500);await page.mouse.wheel(0,500);await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBeGreaterThan(start);
});
test('nested dialogs retain scroll lock and busy review cannot be closed',async({page})=>{
 await page.goto('/?modal-fixture');await page.getByRole('button',{name:'Open player'}).click();const outer=page.locator('dialog').filter({has:page.getByRole('heading',{name:'Player details',exact:true})}).first();
 await page.getByRole('button',{name:'Open adjustment'}).click();const inner=page.getByRole('dialog',{name:'Adjustment review'});await expect(inner).toBeVisible();await inner.getByRole('button',{name:'Begin saving'}).click();await expect(inner.getByRole('button',{name:'Close dialog'})).toBeDisabled();await page.keyboard.press('Escape');await expect(inner).toBeVisible();
 await inner.getByRole('button',{name:'Finish saving'}).click();await page.keyboard.press('Escape');await expect(inner).toHaveCount(0);await expect(page.locator('html')).toHaveClass(/modal-scroll-lock/);await expect(outer).toBeVisible();await expect(page.getByRole('button',{name:'Open adjustment'})).toBeFocused();await page.keyboard.press('Escape');await expect(page.locator('dialog')).toHaveCount(0);await expect(page.locator('html')).not.toHaveClass(/modal-scroll-lock/);
});
test('small mobile viewport keeps long dialog scrollable and close control reachable',async({page})=>{
 await page.setViewportSize({width:360,height:450});await page.goto('/?modal-fixture');await page.getByRole('button',{name:'Open player'}).click();const modal=page.getByRole('dialog',{name:'Player details'}),body=modal.locator('.modal-body');await expect(modal).toBeVisible();const box=await modal.boundingBox();expect(box!.height).toBeLessThanOrEqual(450);expect(box!.width).toBeLessThanOrEqual(360);expect(await body.evaluate(el=>el.scrollHeight>el.clientHeight)).toBe(true);await body.evaluate(el=>el.scrollTop=el.scrollHeight);await expect(modal.getByRole('button',{name:'Last detail'})).toBeInViewport();await expect(modal.getByRole('button',{name:'Close dialog'})).toBeInViewport();await modal.getByRole('button',{name:'Close dialog'}).click();await expect(page.locator('html')).not.toHaveClass(/modal-scroll-lock/);
});
test('module finder navigation releases document lock',async({page})=>{
 await page.goto('/');await page.getByRole('button',{name:'Search modules'}).click();await expect(page.locator('html')).toHaveClass(/modal-scroll-lock/);await page.getByRole('dialog').getByRole('button',{name:/Players/}).click();await expect(page.getByRole('heading',{name:'Players',exact:true})).toBeVisible();await expect(page.locator('html')).not.toHaveClass(/modal-scroll-lock/);
});
