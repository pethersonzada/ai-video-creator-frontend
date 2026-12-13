// Built application, never production. All API routes are controlled fixtures.
import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const base = process.env.VISUAL_BASE_URL || 'http://127.0.0.1:4173/studio.html';
const out = process.env.VISUAL_OUT || 'visual-review/captures';
const browser = await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const reports=[];
await fs.mkdir(out,{recursive:true});
try {
  for (const [width,height] of [[320,740],[360,800],[390,844],[412,915],[768,1024],[1440,900],[1920,1080]]) {
    const mobile=width<=760;
    const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile});
    const failures=[];
    let projectError=false, sampleBoard;
    page.on('pageerror',error=>failures.push(error.message));
    await page.route('**/api/**',async route=>{
      const p=new URL(route.request().url()).pathname;
      let json={};
      if(p.endsWith('/google/status'))json={enabled:true};
      else if(p.endsWith('/auth/login'))json={token:'visual-fixture-only',username:'revisao',admin:false};
      else if(p.endsWith('/google/profile'))json={linked:false};
      else if(p.endsWith('/projects')){if(projectError)return route.fulfill({status:503,json:{error:'Backend indisponível (fixture)'}});json=[{id:1,title:sampleBoard?.title||'Projeto de revisão',storyboard:sampleBoard,updated_at:'2026-12-12T12:00:00Z'},{id:2,title:'Roteiro em desenvolvimento'}];}
      else if(p.endsWith('/ai/providers'))json={providers:[{id:'openrouter',configured:false,allowed_models:['modelo-exemplo:free'],models:[],enabled:false,rpm:5,rpd:20},{id:'groq',configured:true,allowed_models:['modelo-exemplo'],models:['modelo-exemplo'],enabled:true},{id:'cerebras',configured:false,allowed_models:[],models:[]},{id:'chatgpt'}],ratings:[]};
      else if(p.endsWith('/ai/usage')||p.endsWith('/jobs'))json=[];
      await route.fulfill({json,headers:{'Access-Control-Allow-Origin':'*'}});
    });
    const snap=async(name,fullPage=true)=>{
      await page.evaluate(()=>document.fonts.ready);
      await page.waitForTimeout(100);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'overflow '+name+' '+width);
      await page.screenshot({path:out+'/'+width+'-'+name+'.png',fullPage});
    };
    const category=async(label)=>{
      if(mobile&&await page.locator('.avc-back').isVisible())await page.locator('.avc-back').click();
      await page.locator('.avc-settings-nav button').filter({hasText:label}).click();
    };
    const last=async(name)=>{
      if(!mobile)return;
      await page.evaluate(()=>window.scrollTo(0,0));
      await snap(name+'-viewport',false);
      await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
      await snap(name+'-fim',false);
      // Check the actual interactive endpoint, not every DOM rect (collapsed panels
      // and the horizontally clipped timeline may still expose layout rectangles).
      const targets={
        inicio:'.avc-examples [data-example]',
        estudio:'#size',
        login:'[data-register] summary',
        'seguranca-fixture':'[data-logout]',
        'provedor-individual-fixture':'.avc-integration[open] .avc-danger',
        'projetos-fixture':'.avc-tasks summary',
      };
      const target=page.locator(targets[name]).last();
      await target.scrollIntoViewIfNeeded();
      const hit=await target.evaluate(e=>{
        const r=e.getBoundingClientRect(),rail=document.querySelector('.rail').getBoundingClientRect();
        const x=r.left+r.width/2,y=r.top+r.height/2;
        const element=document.elementFromPoint(x,y);
        return {reachable:r.height>0&&r.top>=0&&r.bottom<=rail.top+2&&element!==null&&(element===e||e.contains(element)),top:r.top,bottom:r.bottom,railTop:rail.top,hit:element?.tagName};
      });
      assert.ok(hit.reachable,'bottom navigation obstructs '+name+' '+width+' '+JSON.stringify(hit));
    };
    try {
      await page.goto(base+'#inicio');
      await page.locator('.avc-home-header').waitFor({timeout:10000});
      assert.deepEqual(failures,[], 'interface initialization must not throw');
      await page.locator('#current-thumb:not([hidden])').waitFor({timeout:30000});
      sampleBoard=JSON.parse(await page.locator('#board').inputValue());
      await snap('inicio');await last('inicio');
      await page.locator('[data-route-link=estudio]').click();
      await page.locator('#sequence button').first().waitFor();
      assert.ok(await page.locator('#sequence canvas').count()>0);
      await snap('estudio');await last('estudio');
      await page.locator('#sequence button').nth(1).click();
      assert.equal(await page.locator('#sequence button').nth(1).getAttribute('aria-pressed'),'true');
      await page.locator('#timeline-seek').fill('600');
      await snap('timeline');
      if(mobile)await page.locator('[data-studio-view=script]').click();
      await page.locator('.avc-scene summary').first().click();await snap('roteiro');
      const narration=page.locator('.avc-scene[open] textarea').first();
      const original=await narration.inputValue();
      await narration.fill(original.slice(0,150)+' Revisão.');
      await page.getByRole('button',{name:'Aplicar falas',exact:true}).click();
      await page.waitForFunction(()=>document.getElementById('status').textContent.startsWith('Storyboard importado.'));
      await page.locator('[data-route-link=conta]').click();await page.locator('[data-login]').waitFor();await snap('login');await last('login');
      await page.locator('[data-login] input[name=username]').fill('revisao');
      await page.locator('[data-login] input[name=password]').fill('fixture-only-password');
      await page.locator('[data-login] input.avc-password-toggle').click();
      assert.equal(await page.locator('[data-login] input[name=password]').getAttribute('type'),'text');
      await page.locator('[data-login] button[type=submit]').click();
      await page.locator('[data-private]').waitFor();await snap('conta-fixture');
      await category('Perfil');await snap('perfil-fixture');
      await category('Segurança');assert.equal(await page.locator('[data-google-confirm]').isVisible(),false);await snap('seguranca-fixture');await last('seguranca-fixture');
      await page.locator('[data-google-private] .avc-secondary').first().click();
      await page.locator('[data-google-confirm]').waitFor();await snap('seguranca-confirmacao-fixture');
      await page.getByRole('button',{name:'Cancelar',exact:true}).last().click();
      assert.equal(await page.locator('[data-google-confirm]').isVisible(),false);
      await category('Provedores de IA');await page.locator('.avc-integration').first().waitFor();assert.equal(await page.locator('.avc-benchmark').getAttribute('open'),null);await snap('provedores-fixture');
      await page.locator('.avc-integration summary').first().click();await snap('provedor-individual-fixture');
      assert.equal(await page.locator('.avc-integration[open]').count(),1);await last('provedor-individual-fixture');
      await category('Consumo');await snap('consumo-vazio-fixture');
      await category('Preferências');await snap('preferencias-fixture');
      await page.locator('[data-route-link=projetos]').click();await page.locator('.project-item').first().waitFor();await page.locator('.project-item .project-glyph img').first().waitFor({timeout:15000});await snap('projetos-fixture');await last('projetos-fixture');
      await page.getByRole('searchbox').fill('zzz');assert.equal(await page.locator('.project-item:visible').count(),0);await snap('projetos-sem-resultados-fixture');
      await page.getByRole('searchbox').fill('');await page.getByLabel('Ordenar projetos').selectOption('za');assert.ok(await page.locator('.project-item:visible').count()>0);
      projectError=true;
      await page.locator('[data-route-link=inicio]').click();
      await page.locator('[data-route-link=projetos]').click();
      await page.waitForTimeout(300);
      await snap('projetos-erro-fixture');
      assert.deepEqual(failures,[]);
      reports.push({width,status:'passed'});
    }catch(error){reports.push({width,status:'failed',error:error.message,pageErrors:failures});await page.screenshot({path:out+'/'+width+'-falha.png',fullPage:true}).catch(()=>{});}
    finally{await page.close();}
  }
}finally{await browser.close();await fs.writeFile(out+'/test-results.json',JSON.stringify(reports,null,2));}
console.log(JSON.stringify(reports,null,2));
assert.ok(reports.every(r=>r.status==='passed'),'One or more visual flows failed; see test-results.json.');
