// Regression test: complete UI initialization with no authenticated provider DOM,
// then hydrate and refresh providers using the actual compiled application.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const base=process.env.VISUAL_BASE_URL||'http://127.0.0.1:4173/studio.html';
const reports=[];
try{
  for(const width of [390,1440]){
    const page=await browser.newPage({viewport:{width,height:900}});
    const errors=[];
    let calls=0;
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/api/**',async route=>{
      const path=new URL(route.request().url()).pathname;
      let json={};
      if(path.endsWith('/google/status'))json={enabled:true};
      else if(path.endsWith('/auth/login'))json={token:'startup-fixture',username:'revisao',admin:false};
      else if(path.endsWith('/google/profile'))json={linked:false};
      else if(path.endsWith('/ai/providers')){
        calls++;
        json={providers:[{id:'groq',configured:false,allowed_models:['fixture-model'],models:[],enabled:false},{id:'chatgpt'}],ratings:[]};
      }
      await route.fulfill({json});
    });
    try{
      await page.goto(base+'#inicio');
      assert.deepEqual(errors,[],'signed-out startup');
      await page.locator('.avc-home-header').waitFor({timeout:10000});
      assert.equal(await page.locator('.avc-settings-nav button').count(),5);
      assert.equal(await page.locator('.avc-library-tools').count(),1);
      assert.equal(await page.locator('.avc-scenes').count(),1);
      assert.equal(await page.locator('[data-providers] fieldset').count(),0);
      await page.locator('[data-route-link=conta]').click();
      await page.locator('[data-login] input[name=username]').fill('revisao');
      await page.locator('[data-login] input[name=password]').fill('fixture-only-password');
      await page.locator('[data-login] button[type=submit]').click();
      await page.locator('[data-private]').waitFor({timeout:10000});
      await page.locator('.avc-settings-nav button').filter({hasText:'Provedores de IA'}).click();
      await page.locator('.avc-integration').last().waitFor({timeout:10000});
      assert.equal(await page.locator('.avc-integration').count(),2);
      assert.equal(await page.locator('.avc-benchmark').count(),1);
      assert.equal(await page.locator('.avc-benchmark').getAttribute('open'),null);
      await page.getByRole('button',{name:'Consultar provedores',exact:true}).click();
      await page.waitForFunction(()=>document.querySelectorAll('.avc-integration').length===2);
      assert.ok(calls>=2,'provider refresh must reach fixture');
      assert.equal(await page.locator('.avc-benchmark').count(),1,'observer must not duplicate benchmark');
      assert.deepEqual(errors,[],'provider initialization and refresh');
      reports.push({width,status:'passed'});
    }catch(e){reports.push({width,status:'failed',error:e.message,pageErrors:errors});}
    finally{await page.close();}
  }
}finally{
  await browser.close();
  await fs.mkdir('visual-review/captures',{recursive:true});
  await fs.writeFile('visual-review/captures/startup-tests.json',JSON.stringify(reports,null,2));
}
console.log(JSON.stringify(reports,null,2));
assert.ok(reports.every(r=>r.status==='passed'),'UI initialization regression');
