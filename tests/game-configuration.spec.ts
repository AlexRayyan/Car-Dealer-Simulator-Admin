import {test,expect} from '@playwright/test';

test('configuration draft can be edited, reviewed, retained across navigation and discarded',async({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'Game Configuration',exact:true}).click();
 const cash=page.getByRole('spinbutton',{name:'Starting money',exact:false});
 await expect(cash).toHaveValue('5000');
 await cash.fill('6500');
 await expect(page.getByText('1 group with unsaved changes')).toBeVisible();
 await page.getByRole('button',{name:'Validate & review'}).click();
 const review=page.getByRole('dialog');
 await expect(review.getByRole('cell',{name:'6500'})).toBeVisible();
 await expect(review.getByRole('rowheader').filter({hasText:'Starting money'})).toBeVisible();
 await expect(review.getByRole('columnheader',{name:'Published'})).toBeVisible();
 await expect(review.getByRole('columnheader',{name:'Proposed'})).toBeVisible();
 await expect(review.getByRole('button',{name:'Publish confirmed changes'})).toBeDisabled();
 await expect(review.locator('.environment-banner')).toHaveAttribute('data-environment','production');
 await expect(review.locator('.environment-banner')).toContainText('Demo preview');
 await expect(page.locator('html')).toHaveClass(/modal-scroll-lock/);
 await review.getByRole('button',{name:'Close dialog'}).click();
 await page.getByRole('button',{name:'Players',exact:true}).first().click();
 await page.getByRole('button',{name:'Game Configuration',exact:true}).click();
 await expect(cash).toHaveValue('6500');
 await page.getByRole('button',{name:'Discard draft'}).click();
 await expect(cash).toHaveValue('5000');
});

test('the facility registry, legacy settings and optional catalog are separated',async({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'Game Configuration',exact:true}).click();
 await page.getByRole('button',{name:'Facility unlocks',exact:true}).click();
 await expect(page.getByRole('checkbox',{name:/ available$/})).toHaveCount(43);
 await expect(page.getByText('43 of 43 facility definitions')).toBeVisible();
 await page.getByLabel('Facility group').selectOption('Rental parking');
 await expect(page.getByRole('checkbox',{name:/ available$/})).toHaveCount(10);
 await expect(page.getByText('10 of 43 facility definitions')).toBeVisible();
 await page.getByRole('button',{name:'Legacy parameters'}).click();
 await expect(page.getByText('starting_money',{exact:true})).toBeVisible();
 await expect(page.getByRole('spinbutton')).toHaveCount(0);
 await page.getByRole('button',{name:'Vehicle catalog',exact:true}).click();
 await expect(page.getByRole('spinbutton').first()).toBeDisabled();
 await page.getByRole('button',{name:'Add catalog to draft'}).click();
 await expect(page.getByRole('spinbutton').first()).toBeEnabled();
});

test('delta import rejects bad bounds and valid JSON stays in the draft',async({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'Game Configuration',exact:true}).click();
 await page.getByRole('button',{name:'Import delta'}).click();
 const json=page.getByRole('textbox',{name:'Firebase delta JSON'});
 const delta=(min:number)=>JSON.stringify({parameters:{rental_config:{valueType:'JSON',defaultValue:{value:JSON.stringify({minimumHourlyRate:min})}}}});
 await json.fill(delta(1000001));
 await page.getByRole('button',{name:'Validate and add to draft'}).click();
 await expect(page.getByRole('alert')).toContainText('minimumHourlyRate');
 await json.fill(delta(30));
 await page.getByRole('button',{name:'Validate and add to draft'}).click();
 await page.getByRole('button',{name:/Rental economy/}).click();
 await expect(page.getByRole('spinbutton',{name:'Minimum hourly rate ($)',exact:true})).toHaveValue('30');
});

test('light theme and mobile module navigation work with configuration forms',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/');
 await page.evaluate(()=>localStorage.setItem('cds-theme','light'));
 await page.reload();
 await page.getByRole('button',{name:'Menu',exact:true}).click();
 await page.getByRole('button',{name:'Game Configuration',exact:true}).click();
 await expect(page.locator('.app')).toHaveAttribute('data-theme','light');
 await page.getByRole('button',{name:'Vehicle surface effects',exact:true}).click();
 await page.getByText('Dust',{exact:true}).click();
 await expect(page.getByRole('slider',{name:'90% condition strength'})).toBeVisible();
 const noOverflow=await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth);
 expect(noOverflow).toBeTruthy();
});

test('environment switch confirms and clears isolated configuration drafts',async({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'Game Configuration',exact:true}).click();
 await page.getByRole('spinbutton',{name:/Starting money/}).fill('6500');
 await page.getByRole('button',{name:'Sandbox',exact:true}).click();
 await expect(page.getByRole('dialog')).toContainText('discard unsaved configuration changes');
 await page.getByRole('button',{name:'Switch and discard draft'}).click();
 await expect(page.getByText('Sandbox — isolated testing')).toBeVisible();
 await expect(page.getByRole('button',{name:'Sandbox',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('.environment-sticky')).toHaveAttribute('data-environment','sandbox');
 await expect(page.getByRole('spinbutton',{name:/Starting money/})).toHaveValue('5000');
 await expect(page.getByRole('button',{name:'Players',exact:true})).toBeDisabled();
 await page.getByRole('button',{name:'Production',exact:true}).click();
 await expect(page.getByRole('dialog')).toContainText('affect real players');
 await page.getByRole('button',{name:'Switch',exact:true}).click();
 await expect(page.getByText('Production — live environment')).toBeVisible();
 await expect(page.getByRole('button',{name:'Production',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('.environment-sticky')).toHaveAttribute('data-environment','production');
});
