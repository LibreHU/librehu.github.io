import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm,readFile,symlink} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import {createServer} from 'node:http'
import {createRequire} from 'node:module'
import {server,invite} from './relay.mjs'
import {zipSync} from 'fflate'
import {newCode,proof,seal,unseal} from './src/private.mjs'
import {readZip,archive} from './src/logs.mjs'
const token='only-fictitious-server-token'
const repo='LibreHU/LibreHU-diagnostics'
async function fixture(t,ownerPreview=false,site=''){
  const directory=await mkdtemp(join(tmpdir(),'librehu-test-'))
  const state={private:true,writes:[],reads:0}
  const request=async(url,opt)=>{
    assert.equal(opt.headers.Authorization,'Bearer '+token)
    assert.equal(opt.redirect,'error')
    if(url.endsWith('/git/trees/main?recursive=1')){
      return Response.json({tree:[
        {path:state.path,mode:'100644',size:state.writes[0]?.length,type:'blob'},
        {path:'README.md',mode:'100644',size:348,type:'blob'},
        {path:'reports/../../hidden.txt',mode:'100644',size:349,type:'blob'}
      ],truncated:false})
    }
    if(state.path&&url.endsWith('/contents/'+state.path)&&!opt.method){
      assert.equal(opt.headers.Accept,'application/vnd.github.raw+json')
      state.reads++
      return new Response(state.writes[0])
    }
    if(opt.method!=='PUT'){
      assert.equal(url,'https://api.github.com/repos/'+repo)
      return Response.json({id:1503825869,default_branch:'main',full_name:repo,private:state.private,visibility:state.private?'private':'public',permissions:{push:true,pull:true}})
    }
    const path=url.split('/contents/')[1]
    assert.match(path,/^reports\/AC8227L\/JCAC10003\/lineage-15.1\/20[0-9-]+_[a-f0-9]{16}\.lhu$/)
    state.path=path
    state.writes.push(Buffer.from(JSON.parse(opt.body).content,'base64'))
    return Response.json({content:{path,size:state.writes.at(-1).length},commit:{sha:'a'.repeat(40)}},{status:201})
  }
  const s=createServer().listen(0,'127.0.0.1')
  await once(s,'listening')
  t.after(async()=>{s.close();s.closeAllConnections();await rm(directory,{force:true,recursive:true})})
  const origin='http://127.0.0.1:'+s.address().port
  server({origin:site||origin,token,directory,request,ownerPreview,apiOnly:!!site,listener:s})
  return {state,origin,directory,...await invite(directory)}
}
test('relay blocks wrong origin, replay, public repo and raw files, GitHub gets only ciphertext',async t=>{
  const {origin,state,code}=await fixture(t)
  const data=archive([{file:'logcat.txt',text:'Fictitious diagnostic'}],{})
  const body=await seal(data,code)
  const headers={'Content-Type':'application/octet-stream','X-LibreHU-Invite':await proof(code),'X-LibreHU-Folder':'AC8227L/JCAC10003/lineage-15.1',origin}
  const post=async(h=headers,b=body)=>(await fetch(origin+'/api/reports',{method:'POST',headers:h,body:b})).status
  assert.equal(await post({...headers,origin:'https://example.org'}),403)
  assert.equal(await post({...headers,'X-LibreHU-Invite':await proof(newCode())}),403)
  assert.equal(await post(headers,data),400)
  assert.equal(await post({...headers,'X-LibreHU-Folder':'AC8227L/../test'}),400)
  state.private=false;assert.equal(await post(),502)
  assert.equal(state.writes.length,0)
  state.private=true
  const race=await Promise.all([post(),post()])
  assert.equal(race.filter(status=>status===201).length,1)
  assert(race.every(status=>[200,201,403].includes(status)))
  assert.equal(await post(),200)
  assert.equal(await post(headers,await seal(data,code)),403)
  assert.equal(await post({...headers,'X-LibreHU-Folder':'AC8257/UJC201/fw'}),403)
  assert.equal(state.writes.length,1)
  await assert.rejects(unseal(body,newCode()))
  body[18]^=1
  await assert.rejects(unseal(body,code))
  assert.deepEqual(await unseal(state.writes[0],code),data)
  assert.equal((await fetch(origin+'/.invitations/')).status,404)
  assert.equal((await fetch(origin+'/api/inbox',{method:'POST',headers})).status,404)
  assert.equal((await fetch(origin+'/api/invitations',{method:'POST',headers})).status,404)
  assert.equal((await fetch(origin+'/relay.mjs')).status,404)
  assert.equal((await fetch(origin+'/api/reports')).status,404)
  assert.match(await (await fetch(origin+'/index.html')).text(),/connect-src 'none'/)
})
test('browser to relay and simulated GitHub, then private file import and search',{skip:!process.env.TEST_BROWSER},async t=>{
  const {chromium,firefox}=createRequire(import.meta.url)('playwright')
  const {origin,state}=await fixture(t,true)
  const ff=process.env.TEST_BROWSER==='firefox'
  const browser=ff?await firefox.launch():await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']})
  t.after(()=>browser.close())
  const p=await browser.newPage({locale:'fr-FR'})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(5000)
  await p.goto(origin+'/#logs')
  assert(!(await p.content()).includes(token))
  const [inv]=await Promise.all([p.waitForEvent('download'),p.click('#issueCode')])
  let receipt=await readFile(await inv.path(),'utf8')
  let ticket=receipt.split('\n')[0].split(' · ')[1],code=receipt.split('\n')[3]
  assert.equal(code.length,64)
  if(ff){
    assert.equal(await p.locator('#capture').count(),0)
    for(const id of ['shLogs','winLogs']){
      const [download]=await Promise.all([p.waitForEvent('download'),p.click('#'+id)])
      const script=await readFile(await download.path(),'utf8')
      assert.match(script,/adb(?:\.exe)? root\r?\nadb(?:\.exe)? wait-for-device/)
      assert.doesNotMatch(script,/\bsu\b/)
    }
  }
  const [picked]=await Promise.all([p.waitForEvent('filechooser'),p.click('#openLogs')])
  await picked.setFiles({name:'personal.txt',mimeType:'text/plain',buffer:Buffer.from('E Goodix: test\nSSID: sample-WiFi')})
  await p.click('#prepare')
  assert.doesNotMatch(await p.innerText('#lines'),/sample-WiFi|personal/)
  await p.click('#private')
  const [sendChooser]=await Promise.all([p.waitForEvent('filechooser'),p.click('#sendReceipt')])
  await sendChooser.setFiles({name:'invitation.txt',mimeType:'text/plain',buffer:Buffer.from(receipt)})
  await p.waitForFunction(()=>document.querySelector('#invite').value.length===64)
  assert(await p.isDisabled('#submitLog'))
  assert.equal(state.writes.length,0)
  await p.check('#consent')
  assert(await p.isDisabled('#submitLog'))
  assert.match(await p.innerText('#sendWhy'),/modèle.*firmware.*pseudo.*description du bug/)
  await p.selectOption('#platform','AC8227L')
  await p.fill('#unitModel','jcac10003')
  await p.fill('#firmware','Lineage 15.1')
  await p.fill('#nickname','test-fixture')
  await p.fill('#description','Simulated wake failure')
  await p.check('#consent')
  assert(await p.isEnabled('#submitLog'))
  assert(await p.isHidden('#sendWhy'))
  if(!ff){
    // Reproduce the local-download-only dialog, then authorize the same code.
    await p.click('#generate')
    await p.check('#consent')
    const local=await p.inputValue('#invite')
    assert(await p.isEnabled('#seal'))
    assert(await p.isDisabled('#submitLog'))
    const [file]=await Promise.all([p.waitForEvent('download'),p.click('#seal')])
    const plain=await unseal(await readFile(await file.path()),local)
    assert(readZip(plain).some(r=>r.file==='signalement.txt'))
    assert.match(await p.innerText('#sendWhy'),/Ce code est local/)
    const [registered]=await Promise.all([p.waitForEvent('download'),p.click('#ownInvite')])
    const fresh=await readFile(await registered.path(),'utf8')
    receipt=fresh
    ticket=fresh.split('\n')[0].split(' · ')[1]
    code=fresh.split('\n')[3]
    assert.equal(code,local)
    assert.equal(await p.inputValue('#description'),'Simulated wake failure')
    assert.equal(state.writes.length,0)
    assert(await p.isDisabled('#submitLog'))
    await p.check('#consent')
    assert(await p.isEnabled('#submitLog'))
    assert(await p.isHidden('#sendWhy'))
    await p.click('#submitLog')
    await p.waitForFunction(t=>document.querySelector('#sendState').textContent.includes(t),ticket)
    assert(await p.isDisabled('#submitLog'))
  }else await p.click('#submitLog')
  await p.waitForFunction(t=>document.querySelector('#sendState').textContent.includes(t),ticket)
  assert.equal(state.writes.length,1)
  assert(!state.writes[0].includes('Goodix'))
  const items=readZip(await unseal(state.writes[0],code))
  assert.match(items.find(r=>r.file==='import-1.txt').text,/Goodix/)
  assert.match(items.find(r=>r.file==='signalement.txt').text,/@test-fixture/)
  await p.reload()
  // Load metadata first, verify the local receipt before requesting any report.
  await p.click('#browseInbox')
  await p.waitForSelector('[data-received]')
  assert.equal(await p.locator('[data-received]').count(),1)
  assert(!((await p.innerText('#inbox')).includes('test-fixture')))
  await p.fill('#boxTerm','no such report')
  assert.equal(await p.locator('[data-received]').count(),0)
  await p.fill('#boxTerm',ticket)
  await p.click('[data-received]')
  const choose=async(id,payload)=>{
    const [chooser]=await Promise.all([p.waitForEvent('filechooser'),p.click(id)])
    await chooser.setFiles(payload)
  }
  await choose('#receipt',{name:'invitation.txt',mimeType:'text/plain',buffer:Buffer.from(receipt)})
  await p.waitForFunction(()=>document.querySelector('#secret').value.length===64)
  await p.click('#decrypt')
  await p.waitForSelector('#issueSummary')
  assert.match(await p.innerText('#issueSummary'),/test-fixture/)
  assert.equal(state.reads,1)
  await p.click('#eraseLogs')
  const zip=zipSync({
    ['LibreHU-diagnostics-main/'+state.path]:new Uint8Array(state.writes[0]),
    'LibreHU-diagnostics-main/reports/AC8257/UJC201/fw2/2026-01-01_fedcba0987654321.lhu':new Uint8Array(state.writes[0])
  })
  await choose('#openLogs',{name:'reports.zip',mimeType:'application/zip',buffer:Buffer.from(zip)})
  await p.waitForSelector('#box-family')
  assert.equal(await p.locator('[data-received]').count(),2)
  await p.selectOption('#box-family','AC8257')
  assert.equal(await p.locator('[data-received]').count(),1)
  assert.match(await p.innerText('#boxResults'),/UJC201/)
  await p.selectOption('#box-family','AC8227L')
  await p.selectOption('#box-firmware','lineage-15.1')
  await p.click('[data-received]')
  await p.fill('#secret',code)
  await p.click('#decrypt')
  await p.waitForSelector('#issueSummary')
  assert.equal(state.reads,1)
  await p.click('#eraseLogs')
  await p.setInputFiles('#openLogsFile',{name:ticket+'.lhu',mimeType:'application/octet-stream',buffer:state.writes[0]})
  await p.fill('#secret',newCode())
  await p.click('#decrypt')
  await p.waitForSelector('#unlockError:not(:empty)')
  await p.fill('#secret',code)
  await p.click('#decrypt')
  await p.fill('#find','goodix')
  await p.waitForFunction(()=>document.querySelector('#count').textContent==='1 ligne')
  assert.match(await p.innerText('#lines'),/Goodix/)
  assert.deepEqual(errors,[])
})

test('inbox requires owner mode, correct origin, private repository and proof for a report',async t=>{
  const {origin,state,code}=await fixture(t,true)
  const inbox=(auth,source=origin)=>fetch(origin+'/api/inbox',{method:'POST',headers:{origin:source,'X-LibreHU-Invite':auth}})
  assert.equal((await inbox('list','https://example.org')).status,403)
  assert.equal((await inbox('../README.md')).status,403)
  assert.deepEqual((await (await inbox('list')).json()).paths,[])
  assert.equal((await inbox(await proof(code))).status,404)
  state.private=false
  assert.equal((await inbox('list')).status,502)
  assert.equal(state.reads,0)
})

import {reportsPage} from './reports-page.mjs'

test('upload-only relay restricts CORS, routes and credentials',async t=>{
  const site='https://librehu.github.io'
  const {origin,state}=await fixture(t,false,site)
  const headers={Origin:site,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type,x-librehu-invite,x-librehu-folder'}
  const preflight=h=>fetch(origin+'/api/reports',{headers:h,method:'OPTIONS'})
  const result=await preflight(headers)
  assert.equal(result.status,204)
  assert.equal(result.headers.get('access-control-allow-origin'),site)
  assert.equal(result.headers.get('access-control-allow-credentials'),null)
  assert.equal(result.headers.get('access-control-allow-methods'),'POST')
  assert.equal((await preflight({...headers,'Access-Control-Request-Method':'PUT'})).status,403)
  for(const other of ['null','https://librehu.github.io.invalid','http://librehu.github.io']){
    const bad=await preflight({...headers,Origin:other})
    assert.equal(bad.status,403)
    assert.equal(bad.headers.get('access-control-allow-origin'),null)
  }
  for(const path of ['/','/index.html','/api/inbox','/api/invitations','/api/reports?test']){
    const res=await fetch(origin+path,{method:path.startsWith('/api')?'POST':'GET',headers:{Origin:site}})
    assert.equal(res.status,404)
  }
  assert.throws(()=>server({origin:site,token,apiOnly:true,ownerPreview:true}))
  assert.throws(()=>server({origin:site,apiOnly:true}))
  const html=await readFile('dist/index.html','utf8')
  for(const bad of ['https://host/path','http://insecure.example','https://host?key=value','https://u:pw@host','null'])assert.throws(()=>reportsPage(html,bad))
  assert.equal(state.writes.length,0)
})
test('browser on a separate static origin sends one invited encrypted report',{skip:!process.env.TEST_BROWSER},async t=>{
  const {chromium,firefox}=createRequire(import.meta.url)('playwright')
  let page
  const site=createServer((req,res)=>{
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'})
    res.end(page)
  }).listen(0,'127.0.0.1')
  await once(site,'listening')
  t.after(()=>{site.close();site.closeAllConnections()})
  const url='http://127.0.0.1:'+site.address().port
  const {origin,state,code,ticket}=await fixture(t,false,url)
  page=reportsPage(await readFile('dist/index.html','utf8'),origin)
  const b=process.env.TEST_BROWSER==='firefox'?await firefox.launch():await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']})
  t.after(()=>b.close())
  const p=await b.newPage({locale:'fr-FR'})
  p.setDefaultTimeout(7500)
  const calls=[]
  p.on('request',req=>{if(req.url().startsWith(origin+'/'))calls.push(req)})
  await p.goto(url+'/#logs')
  assert.equal(await p.locator('#issueCode').count(),0)
  assert(!page.includes(token))
  await p.setInputFiles('#openLogsFile',{name:'data.log',mimeType:'text/plain',buffer:Buffer.from('test radio')})
  await p.click('#prepare')
  await p.click('#private')
  assert.equal(await p.locator('#ownInvite').count(),0)
  await p.fill('#invite',code)
  await p.selectOption('#platform','AC8227L')
  await p.fill('#unitModel','JCAC10003')
  await p.fill('#firmware','lineage-15.1')
  await p.fill('#nickname','fiction')
  await p.fill('#description','radio test')
  assert.equal(calls.length,0)
  await p.check('#consent')
  await p.click('#submitLog')
  await p.waitForFunction(t=>document.querySelector('#sendState').textContent.includes(t),ticket)
  assert.equal(state.writes.length,1)
  assert.equal(calls.filter(r=>r.method()==='POST').length,1)
  assert.equal(state.writes[0].includes('fiction'),false)
  assert.equal(state.writes[0].includes('test radio'),false)
  const rows=readZip(await unseal(state.writes[0],code))
  assert.match(rows.find(r=>r.file==='signalement.txt').text,/fiction/)
})

test('refuse invitation storage under the website, including symlinks',async t=>{
  await assert.rejects(invite('.'),/absolute path/)
  await assert.rejects(invite(process.cwd()),/outside the site/)
  const tmp=await mkdtemp(join(tmpdir(),'librehu-dir-'))
  t.after(()=>rm(tmp,{force:true,recursive:true}))
  const link=join(tmp,'site')
  await symlink(process.cwd(),link,'dir')
  assert.throws(()=>server({origin:'https://librehu.github.io',directory:link,token}),/outside the site/)
})

test('private test link: one send action, no account, retry, and confirmed receipt',{skip:!process.env.TEST_BROWSER},async t=>{
  const {chromium,firefox}=createRequire(import.meta.url)('playwright')
  let page
  const site=createServer((req,res)=>{
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'})
    res.end(page)
  }).listen(0,'127.0.0.1')
  await once(site,'listening')
  t.after(()=>{site.close();site.closeAllConnections()})
  const url='http://127.0.0.1:'+site.address().port
  const {origin,state,code,ticket}=await fixture(t,false,url)
  page=reportsPage(await readFile('dist/index.html','utf8'),origin)
  const b=process.env.TEST_BROWSER==='firefox'?await firefox.launch():await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']})
  t.after(()=>b.close())
  const p=await b.newPage({locale:'fr-FR',viewport:{width:360,height:720}})
  p.setDefaultTimeout(7500)
  const requests=[],errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.on('request',req=>requests.push(req))
  await p.goto(url+'/#logs/'+code)
  await p.waitForSelector('#openLogs')
  assert.equal(p.url(),url+'/#logs')
  assert.equal(await p.locator('#browseInbox,#issueCode').count(),0)
  await p.setInputFiles('#openLogsFile',{name:'versions.txt',mimeType:'text/plain',buffer:Buffer.from('Lineage-15.1\ntest\nJCAC10003\nAC8227L')})
  await p.click('#prepare')
  assert.equal(await p.locator('#private,#invite,#ownInvite,#sendReceipt').count(),0)
  assert.equal(await p.inputValue('#quickModel'),'JCAC10003')
  assert.equal(await p.inputValue('#quickFW'),'Lineage-15.1')
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
  assert(!await p.locator('main').innerText().then(s=>/GitHub CLI|Node.js/.test(s)))
  await p.fill('#quickNick','fiction')
  await p.fill('#quickBug','radio test')
  assert(!requests.some(r=>r.method()==='POST'))
  state.private=false
  await p.click('#sendNow')
  await p.waitForFunction(()=>document.querySelector('#quickStatus').textContent.includes('non confirmé'))
  assert.equal(state.writes.length,0)
  state.private=true
  await p.click('#sendNow')
  await p.waitForFunction(t=>document.querySelector('#quickStatus').textContent.includes(t),ticket)
  assert.equal(await p.isVisible('#sendNow'),false)
  assert.equal(state.writes.length,1)
  assert.equal(requests.filter(r=>r.method()==='POST').length,2)
  for(const req of requests){
    assert(!req.url().includes(code)&&!JSON.stringify(req.headers()).includes(code))
    assert(!req.postDataBuffer()?.includes(code))
  }
  assert.equal(state.writes[0].includes('fiction'),false)
  const rows=readZip(await unseal(state.writes[0],code))
  assert.match(rows.find(r=>r.file==='signalement.txt').text,/radio test/)
  assert.deepEqual(errors,[])
})
