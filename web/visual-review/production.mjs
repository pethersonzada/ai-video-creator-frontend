import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const raw=JSON.parse(await fs.readFile('studio/cinema-o-aviso-voice.json','utf8'));
const board=structuredClone(raw);
const script=board.scenes.flatMap(s=>s.shots.map(t=>t.line)).filter(Boolean).join(' ');
const plan={title:'Parte um',script,arc:'Chegada',ending:'Reação',continuity:'Mesmo elenco'};
const outline={title:'Série de teste',arc:'Teste',cast:board.cast,narratorVoice:board.narratorVoice,world:board.world,genre:board.genre,recurring_places:[],recurring_objects:[],personalities:board.cast.map(()=> 'Curioso'),chronology:'Uma noite',art_direction:'Cartoon',episodes:[plan,{...plan,title:'Parte dois'}]};
const idea={title:'Farol',theme:'Mistério no farol',hook:'Uma luz',synopsis:'Sinal',characters:['Joana'],structure:['Chegada','Fim'],art_direction:'Cartoon',ending:'Descoberta',claims:[]};
const reports=[];await fs.mkdir('../production-artifacts',{recursive:true});
try{
 for(const width of [390,1440]){
  const page=await browser.newPage({viewport:{width,height:900}});const errors=[];let saved=null,job=null;
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/**',async route=>{
   const p=new URL(route.request().url()).pathname,method=route.request().method();const req=method==='POST'?route.request().postDataJSON():null;
   let json={};
   if(p.endsWith('/google/status'))json={enabled:false};
   else if(p.endsWith('/auth/login'))json={token:'fixture',username:'revisao',admin:false};
   else if(p.endsWith('/auth/status'))json={accountId:'12345678-1234-4321-8234-123456789abc',username:'revisao',admin:false};
   else if(p.endsWith('/production/capabilities'))json={contract:'cinema-production-v1',maxParts:6,targets:['auto','groq','openrouter'],budgetUsd:0};
   else if(p.endsWith('/ai/providers'))json={providers:[],ratings:[]};
   else if(p.endsWith('/production/jobs')){job=req;json={id:'fixture-task',status:'succeeded',result:{operation:req.operation,production:req.operation==='idea'?idea:req.operation==='outline'?outline:board}};}
   else if(p.endsWith('/production/series')&&method==='POST'){saved={id:'fixture-series',revision:1,manifest:req.manifest};json=saved;}
   else if(p.endsWith('/production/series')&&method==='GET')json=saved?[{id:saved.id,title:saved.manifest.outline.title}]:[];
   else if(p.endsWith('/production/series/fixture-series')&&method==='POST'){assert.equal(req.revision,saved.revision);saved={...saved,revision:saved.revision+1,manifest:req.manifest};json=saved;}
   else if(p.endsWith('/production/series/fixture-series'))json=saved;
   else if(p.endsWith('/projects')||p.endsWith('/jobs'))json=[];
   await route.fulfill({json});
  });
  try{
   await page.goto('http://127.0.0.1:4173/studio.html#estudio');
   await page.locator('body[data-account=signed-out]').waitFor();
   assert.equal(await page.locator('.rail').isVisible(),false);assert.equal(await page.locator('[data-screen=estudio]').isVisible(),false);
   assert.equal(await page.locator('.account-poster').isVisible(),false);
   await page.evaluate(()=>location.hash='projetos');await page.waitForFunction(()=>location.hash==='#conta');
   assert.equal(await page.locator('[data-screen=projetos]').isVisible(),false);
   await page.screenshot({path:'../production-artifacts/login-'+width+'.png',fullPage:true});
   await page.locator('[data-login] input[name=username]').fill('revisao');
   await page.locator('[data-login] input[name=password]').fill('fixture-only-password');
   await page.locator('[data-login] button[type=submit]').click();
   await page.locator('body[data-account=signed-in]').waitFor();
   await page.locator('[data-route-link=inicio]').click();
   await page.locator('.production-panel > summary').click();
   const panel=page.locator('.production-panel');
   await panel.getByLabel('Partes',{exact:true}).locator('option[value="6"]').waitFor({state:'attached'});
   const stored=await page.evaluate(async()=>{const {openMediaLibrary}=await import('/studio/production-media.js');const a=await openMediaLibrary('12345678-1234-4321-8234-123456789abc'),b=await openMediaLibrary('22222222-1234-4321-8234-123456789abc');await a.save('fixture-storage','episode-1',{movie:new Blob(['fixture bytes']),stamp:'one',srt:'fixture',fallback:false});const again=await openMediaLibrary('12345678-1234-4321-8234-123456789abc');const hit=await again.get('fixture-storage','episode-1','one');const miss=await b.get('fixture-storage','episode-1','one');const changed=await again.get('fixture-storage','episode-1','changed');await a.removeSeries('fixture-storage');await b.removeSeries('fixture-storage');return {text:await hit.movie.text().catch(()=>''),hit:!!hit,miss:!!miss,changed:!!changed};});assert.ok(stored.hit&&!stored.miss&&!stored.changed);
   await panel.getByRole('button',{name:'Surpreenda-me',exact:true}).click();
   await panel.getByText('Ideia inédita recebida do provedor.').waitFor();
   await panel.getByLabel('Partes',{exact:true}).selectOption('2');
   const originalScript=script+' '+script;
   await panel.getByLabel('Roteiro próprio completo (opcional; narração sem marcadores)').fill(originalScript);
   await panel.getByRole('button',{name:'Planejar e salvar produção'}).click();
   await panel.getByText('Produção salva.',{exact:false}).waitFor();
   assert.equal(job.operation,'outline');assert.equal(job.parts,2);assert.equal(job.script,originalScript);
   await panel.getByLabel('Narração do episódio').fill('Texto alterado sem perda.');
   await panel.getByRole('button',{name:'Salvar narração'}).click();
   await panel.getByText('Narração salva;', {exact:false}).waitFor();
   assert.equal(saved.manifest.episodes[0].plan.script,'Texto alterado sem perda.');
   await panel.getByLabel('Narração do episódio').fill(script);
   await panel.getByRole('button',{name:'Gerar storyboard deste episódio'}).click();
   await panel.getByText('Storyboard salvo apenas neste episódio.').waitFor();
   await panel.getByRole('button',{name:'Aprovar e bloquear episódio'}).click();
   await panel.getByText('Episódio aprovado e bloqueado.').waitFor();
   assert.ok(saved.manifest.episodes[0].approved);
   const approved=JSON.stringify(saved.manifest.episodes[0]);
   await panel.getByLabel('Episódio',{exact:true}).selectOption('1');
   await panel.getByRole('button',{name:'Gerar storyboards pendentes'}).click();
   await panel.getByText('Storyboards pendentes gerados e salvos. Episódios aprovados preservados.').waitFor();
   assert.equal(job.episode,1);assert.ok(saved.manifest.episodes[1].board);
   assert.equal(JSON.stringify(saved.manifest.episodes[0]),approved);
   await panel.getByLabel('Cena para regenerar').selectOption('0');
   await panel.getByRole('button',{name:'Regenerar somente a cena selecionada'}).click();
   await panel.getByText('Cena regenerada; demais cenas preservadas.').waitFor();
   assert.equal(job.operation,'scene');assert.equal(job.scene,0);assert.equal(JSON.stringify(saved.manifest.episodes[0]),approved);
   await page.screenshot({path:'../production-artifacts/production-'+width+'.png',fullPage:true});
   await panel.getByRole('button',{name:'Abrir prévia e editar no estúdio'}).click();
   await page.locator('[data-screen=estudio]:not([hidden])').waitFor();
   assert.equal(await page.locator('#studio-title').textContent(),board.title);
   assert.deepEqual(errors,[]);
   reports.push({width,status:'passed',fixture:true});
  }catch(e){reports.push({width,status:'failed',error:e.message,pageErrors:errors});await page.screenshot({path:'../production-artifacts/error-'+width+'.png',fullPage:true});}
  finally{await page.close();}
 }
}finally{await browser.close();await fs.writeFile('../production-artifacts/report.json',JSON.stringify(reports,null,2));}
console.log(JSON.stringify(reports,null,2));assert.ok(reports.every(x=>x.status==='passed'));
