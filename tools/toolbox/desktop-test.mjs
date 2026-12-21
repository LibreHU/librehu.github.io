import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFile} from 'node:fs/promises'
import {desktop} from './desktop.mjs'
import {unseal} from './src/private.mjs'
import {readZip} from './src/logs.mjs'

test('desktop accepts only its local session and files a new or reopened encrypted report',async t=>{
  const token='test-only-credential'
  const {chromium,firefox}=createRequire(import.meta.url)('playwright')
  const writes=[],errors=[],requests=[]
  let denied=true
  const mock=async(url,opt)=>{
    assert.equal(opt.headers.Authorization,'Bearer '+token)
    if(opt.method==='GET'){
      assert.equal(url,'https://api.github.com/repos/LibreHU/LibreHU-diagnostics')
      return Response.json({id:1503825869,full_name:'LibreHU/LibreHU-diagnostics',private:true,visibility:'private',
        default_branch:'main',permissions:{push:!denied}})
    }
    const path=url.split('/contents/')[1]
    const bytes=Buffer.from(JSON.parse(opt.body).content,'base64')
    writes.push({path,bytes})
    return Response.json({content:{path,size:bytes.length},commit:{sha:'c'.repeat(40)}},{status:201})
  }
  const {http,url}=await desktop(await readFile('dist/index.html','utf8'),async()=>token,mock)
  t.after(()=>{http.close();http.closeAllConnections()})
  const {origin}=new URL(url)
  assert.equal((await fetch(origin)).status,404)
  assert.equal((await fetch(new URL('./send',url),{method:'POST',headers:{origin:'https://example.org'}})).status,403)
  const html=await (await fetch(url)).text()
  assert(!html.includes(token))
  assert.match(html,/connect-src 'self'/)
  assert.match(await (await fetch(new URL('./index.html',url))).text(),/connect-src 'none'/)
  const browser=process.env.TEST_BROWSER==='firefox'?await firefox.launch():
    await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']})
  t.after(()=>browser.close())
  const p=await browser.newPage({locale:'fr-FR'})
  p.setDefaultTimeout(7500)
  p.on('pageerror',e=>errors.push(e.message))
  p.on('request',req=>{if(req.url().startsWith('http'))requests.push(req.url())})
  await p.addInitScript(()=>{
    const draw=CanvasRenderingContext2D.prototype.fillText
    window.digits=''
    CanvasRenderingContext2D.prototype.fillText=function(text,...args){
      if(this.canvas.closest('.challenge'))window.digits=(window.digits+text).slice(-5)
      return draw.call(this,text,...args)
    }
  })
  await p.goto(url)
  await p.setInputFiles('#openLogsFile',{name:'example.log',mimeType:'text/plain',buffer:Buffer.from('fixture')})
  await p.click('#prepare')
  await p.click('#private')
  await p.selectOption('#platform','AC8227L')
  await p.fill('#unitModel','jcac10003')
  await p.fill('#firmware','Lineage 15.1')
  await p.fill('#nickname','test-fixture')
  await p.fill('#description','Simulated wake failure')
  const code=await p.inputValue('#invite')
  await p.check('#consent')
  assert(await p.isDisabled('#submitLog'))
  await p.fill('#captcha',await p.evaluate(()=>window.digits))
  await p.click('#submitLog')
  await p.waitForFunction(()=>document.querySelector('#sendState').textContent.includes('Accès refusé'))
  assert.equal(writes.length,0)
  denied=false
  await p.click('#submitLog')
  await p.waitForSelector('#sendState a')
  assert(await p.isDisabled('#submitLog'))
  assert.equal(writes.length,1)
  const {bytes,path}=writes[0]
  assert.match(path,/^reports\/AC8227L\/JCAC10003\/lineage-15.1\/20[0-9-]+_[a-f0-9]{16}\.lhu$/)
  assert.equal(bytes.includes('fixture'),false)
  assert.equal(bytes.includes(code),false)
  const rows=readZip(await unseal(new Uint8Array(bytes),code))
  assert(rows.find(row=>row.file==='signalement.txt').text.includes('Simulated wake failure'))
  const [file]=await Promise.all([p.waitForEvent('download'),p.click('#seal')])
  assert.deepEqual(await readFile(await file.path()),bytes)
  await p.click('#closeSend')
  await p.click('#eraseLogs')
  await p.setInputFiles('#openLogsFile',{name:'received.lhu',mimeType:'application/octet-stream',buffer:bytes})
  await p.fill('#secret',code)
  await p.click('#decrypt')
  await p.click('#fileGithub')
  await p.waitForSelector('#fileStatus a')
  assert.deepEqual(writes[1],writes[0])
  assert(requests.every(link=>link.startsWith(origin+'/')))
  assert.deepEqual(errors,[])
})
