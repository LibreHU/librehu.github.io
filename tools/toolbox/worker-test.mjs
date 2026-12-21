import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFile} from 'node:fs/promises'
import {makeReader,wrapReport,unwrapReport} from './src/envelope.mjs'
import {receive} from './worker.mjs'
import {readZip} from './src/logs.mjs'
const host='librehu-diagnostics.example.workers.dev',origin='https://'+host
const site='https://librehu.github.io'
const env={GITHUB_TOKEN:'fiction',TURNSTILE_SECRET:'mock-secret',TURNSTILE_SITE_KEY:'mock-site-key'}
const folder='AC8227L/JCAC10003/lineage-15.1'
function fixture(){
  const state={writes:[],verified:true}
  async function network(url,options){
    if(url.endsWith('/siteverify')){
      assert.deepEqual(JSON.parse(options.body),{secret:env.TURNSTILE_SECRET,response:'mock'})
      return Response.json({success:state.verified,hostname:host,action:'diagnostics'})
    }
    assert.equal(options.headers.Authorization,'Bearer fiction')
    if(options.method==='GET'){
      assert.equal(url,'https://api.github.com/repos/LibreHU/LibreHU-diagnostics')
      return Response.json({id:1503825869,full_name:'LibreHU/LibreHU-diagnostics',default_branch:'main',
        private:true,visibility:'private',permissions:{push:true}})
    }
    const path=url.split('/contents/')[1],bytes=Buffer.from(JSON.parse(options.body).content,'base64')
    assert(path.startsWith('reports/'+folder+'/'))
    state.writes.push({path,bytes})
    return Response.json({content:{path,size:bytes.length},commit:{sha:'a'.repeat(40)}},{status:201})
  }
  return {state,network}
}
test('Only the matching reader opens reports. Wrong ticket, damaged files and mismatched keys fail',async()=>{
  const keys=await makeReader(),other=await makeReader(),payload=new TextEncoder().encode('test')
  assert.equal(keys.recipient.length,392)
  const {bytes,ticket}=await wrapReport(payload,keys.recipient)
  assert.deepEqual(await unwrapReport(bytes,keys.reader,ticket),payload)
  await assert.rejects(unwrapReport(bytes,other.reader,ticket))
  await assert.rejects(unwrapReport(bytes,keys.reader,'wrong'))
  bytes[bytes.length-1]^=1
  await assert.rejects(unwrapReport(bytes,keys.reader,ticket))
})
test('Worker rejects other origins, missing secrets, plaintext, bad folders and failed CAPTCHA',async()=>{
  const {state,network}=fixture()
  const keys=await makeReader(),{bytes,ticket}=await wrapReport(new Uint8Array(100),keys.recipient)
  const submit=(extra={},body=bytes,bindings=env)=>receive(new Request(origin+'/api/reports',{method:'POST',headers:{
    Origin:site,'Content-Type':'application/octet-stream','Content-Length':String(body.length),
    'X-LibreHU-Ticket':ticket,'X-LibreHU-Folder':folder,'X-LibreHU-Challenge':'mock',...extra},body}),bindings,network)
  assert.equal((await submit({Origin:'https://example.org'})).status,403)
  assert.equal((await submit({},bytes,{})).status,503)
  assert.equal((await submit({'X-LibreHU-Folder':'../../path'})).status,400)
  assert.equal((await submit({'Content-Length':String(13*1024*1024)})).status,413)
  assert.equal((await submit({},new Uint8Array(400))).status,400)
  state.verified=false
  assert.equal((await submit()).status,403)
  assert.equal(state.writes.length,0)
  state.verified=true
  assert.deepEqual(await (await submit()).json(),{ticket})
  assert.equal(state.writes.length,1)
  assert.deepEqual(state.writes[0].bytes,Buffer.from(bytes))
  const chunked=new Request(origin+'/api/reports',{method:'POST',headers:{Origin:site,'Content-Type':'application/octet-stream',
    'X-LibreHU-Ticket':ticket,'X-LibreHU-Folder':folder,'X-LibreHU-Challenge':'mock'},body:bytes})
  assert.equal(chunked.headers.get('Content-Length'),null)
  assert.equal((await receive(chunked,env,network)).status,201)
  const frame=await receive(new Request(origin+'/check'),env,network)
  assert(frame.headers.get('Content-Security-Policy').includes('frame-ancestors '+site))
  const html=await frame.text()
  assert(!html.includes(env.GITHUB_TOKEN)&&!html.includes(env.TURNSTILE_SECRET))
})
test('browser to Worker to private report reader without a tester login or key',{skip:!process.env.TEST_BROWSER},async t=>{
  const {chromium,firefox}=createRequire(import.meta.url)('playwright')
  const browser=process.env.TEST_BROWSER==='firefox'?await firefox.launch():await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']})
  t.after(()=>browser.close())
  const p=await browser.newPage({locale:'fr-FR'})
  p.setDefaultTimeout(7500)
  const {state,network}=fixture()
  const offline=await readFile('dist/index.html','utf8')
  let page=offline,connected=false
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.route(site+'/**',route=>route.fulfill({contentType:'text/html',body:page}))
  await p.route(origin+'/**',async route=>{
    const req=route.request()
    const headers=await req.allHeaders()
    const body=req.postDataBuffer()
    if(body)headers['content-length']=String(body.length)
    const result=await receive(new Request(req.url(),{method:req.method(),headers,body}),connected?env:{...env,GITHUB_TOKEN:''},network)
    await route.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body:Buffer.from(await result.arrayBuffer())})
  })
  await p.route('https://challenges.cloudflare.com/**',r=>r.fulfill({contentType:'text/javascript',body:"window.turnstile={render:(id,opts)=>opts.callback('mock')};ready()"}))
  await p.goto(site+'/toolbox/index.html#reader')
  const [file]=await Promise.all([p.waitForEvent('download'),p.click('#makeKey')])
  const keys=JSON.parse(await readFile(await file.path(),'utf8'))
  assert.equal(await p.inputValue('#publicKey'),keys.recipient)
  await p.reload()
  await p.setInputFiles('#loadReaderFile',{name:'reader.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(keys))})
  await p.waitForFunction(()=>document.querySelector('#publicKey').value.length>0)
  assert.equal(await p.inputValue('#publicKey'),keys.recipient)
  assert(!(await p.content()).includes(keys.reader))
  page=offline.replace("connect-src 'none'",'connect-src '+origin+'; frame-src '+origin)
    .replace('<head>','<head><meta name="librehu-worker" content="'+origin+'" data-recipient="'+keys.recipient+'">')
  await p.goto(site+'/toolbox/?test#logs')
  await p.setInputFiles('#openLogsFile',{name:'versions.txt',mimeType:'text/plain',buffer:Buffer.from('Lineage-15.1\ntest\nJCAC10003\nAC8227L')})
  await p.click('#prepare')
  await p.fill('#quickNick','test-user')
  await p.fill('#quickBug','radio test')
  assert.equal(await p.locator('#private,#invite,#secret').count(),0)
  assert.equal(state.writes.length,0)
  await p.waitForSelector('#savePrivate')
  assert(!await p.isVisible('#sendNow'))
  const [backup]=await Promise.all([p.waitForEvent('download'),p.click('#savePrivate')])
  const encrypted=await readFile(await backup.path())
  assert.equal(encrypted.subarray(0,4).toString(),'LHU2')
  assert.equal(state.writes.length,0)
  connected=true
  await p.click('#checkAgain')
  await p.waitForFunction(()=>window.frames.length===1)
  await p.waitForLoadState('networkidle')
  await p.click('#sendNow')
  await p.waitForFunction(()=>document.querySelector('#quickStatus').textContent!=='Envoi en cours…')
  assert.match(await p.innerText('#quickStatus'),/Rapport reçu/)
  assert.equal(state.writes.length,1)
  const {bytes}=state.writes[0]
  assert.deepEqual(bytes,encrypted)
  assert(!bytes.includes('test-user'))
  const rows=readZip(await unwrapReport(bytes,keys.reader))
  assert(rows.find(r=>r.file==='signalement.txt').text.includes('radio test'))
  await p.click('#eraseLogs')
  await p.setInputFiles('#openLogsFile',{name:'file.lhu',mimeType:'application/octet-stream',buffer:bytes})
  await p.setInputFiles('#readerKeyFile',{name:'key.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(keys))})
  await p.waitForSelector('#issueSummary')
  assert.match(await p.innerText('#issueSummary'),/test-user/)
  assert.deepEqual(errors,[])
})

test('Wrangler inherits both secrets and declares only the public Turnstile site key',async()=>{
  const config=JSON.parse(await readFile(new URL('./wrangler.jsonc',import.meta.url),'utf8'))
  assert.equal(config.name,'librehu-diagnostics')
  assert.equal(config.main,'worker.mjs')
  assert.equal(config.workers_dev,true)
  assert.equal(config.preview_urls,false)
  assert.equal(config.observability.enabled,false)
  assert.deepEqual(Object.keys(config.vars),['TURNSTILE_SITE_KEY'])
  assert.match(config.vars.TURNSTILE_SITE_KEY,/^0x[A-Za-z0-9_-]{10,98}$/)
  assert.deepEqual(config.secrets,{required:['GITHUB_TOKEN','TURNSTILE_SECRET']})
})
