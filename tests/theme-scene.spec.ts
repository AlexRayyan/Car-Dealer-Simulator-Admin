import {test,expect} from '@playwright/test';
test('day-night scene switches and persists without blocking navigation',async({page})=>{
 await page.goto('/');const root=page.locator('.celestial-root');await expect(root).toHaveAttribute('data-theme','dark');
 const control=page.getByRole('button',{name:'Light mode',exact:true});await control.click();
 await expect(root).toHaveAttribute('data-theme','light');
 await expect(page.getByRole('button',{name:'Dark mode',exact:true})).toBeVisible();
 await expect.poll(async()=>await page.locator('.celestial-toggle .sky-sun').evaluate(el=>getComputedStyle(el).opacity)).toBe('1');
 await expect.poll(async()=>await page.locator('.celestial-toggle .sky-stars').evaluate(el=>getComputedStyle(el).opacity)).toBe('0');
 await page.getByRole('navigation').getByRole('button',{name:'Players'}).click();
 await expect(page.getByRole('heading',{name:'Players',exact:true})).toBeVisible();await page.reload();await expect(root).toHaveAttribute('data-theme','light');
 await page.getByRole('button',{name:'Dark mode',exact:true}).click();await expect(root).toHaveAttribute('data-theme','dark');
 await expect.poll(async()=>await page.locator('.celestial-toggle .sky-moon').evaluate(el=>getComputedStyle(el).opacity)).toBe('1');
});
test('reduced motion disables celestial transitions',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});await page.goto('/');
 await page.getByRole('button',{name:'Light mode',exact:true}).click();
 const sun=page.locator('.celestial-toggle .sky-sun');await expect(sun).toHaveCSS('transition-duration','0s');
 await expect(sun).toHaveCSS('opacity','1');
 await expect(page.locator('.celestial-root')).not.toHaveClass(/theme-changing/);
});
test('rapid theme reversals remain consistent and mobile-safe',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('/');
 await page.getByRole('button',{name:'Light mode',exact:true}).click();
 await page.getByRole('button',{name:'Dark mode',exact:true}).click();
 await page.getByRole('button',{name:'Light mode',exact:true}).click();
 await expect(page.locator('.celestial-root')).toHaveAttribute('data-theme','light');
 await expect.poll(async()=>await page.locator('.celestial-root').evaluate(el=>el.classList.contains('theme-changing'))).toBe(false);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
 expect(await page.evaluate(()=>localStorage.getItem('cds-theme'))).toBe('light');
});
