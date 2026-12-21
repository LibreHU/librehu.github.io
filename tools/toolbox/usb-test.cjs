const {chromium,firefox}=require('playwright')
const fs=require('node:fs')
const {unzipSync,strFromU8}=require('fflate')
const assert=require('node:assert/strict')
;(async()=>{
 const b=process.env.TEST_BROWSER==='firefox'?await firefox.launch():await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']})
 const p=await b.newPage({locale:'fr-FR'})
 const errors=[];p.on('pageerror',err=>errors.push(err.message))
 p.setDefaultTimeout(5000)
 const xpi=process.env.FOX_WEBUSB_XPI
 if(xpi){
   const parts=unzipSync(fs.readFileSync(xpi))
   await p.addInitScript({content:strFromU8(parts['webusb_core.js'])+'\n;'+strFromU8(parts['page_polyfill.js'])})
 }
 await p.addInitScript(fox=>{
   let waiting=[],ready=[],request=null
   window.log=[]
   const text=new TextEncoder()
   function send(buf){const data={status:'ok',data:new DataView(buf.buffer)};if(waiting.length)waiting.shift()(data);else ready.push(data)}
   function packet(cmd,id,other,str=''){
     const data=text.encode(str),head=new Uint32Array(6)
     head[0]=new Uint32Array(text.encode(cmd).buffer)[0];head[1]=id;head[2]=other;head[3]=data.length
     head[4]=data.reduce((a,b)=>a+b,0);head[5]=~head[0];send(head);if(data.length)send(data)
   }
   const alt={interfaceClass:255,interfaceSubclass:66,interfaceProtocol:1,alternateSetting:0,endpoints:['in','out'].map((direction,i)=>({direction,endpointNumber:i+1,type:'bulk',packetSize:512}))}
   const conf={configurationValue:1,interfaces:[{interfaceNumber:0,alternate:alt,alternates:[alt]}]}
   const fake={configurations:[conf],configuration:conf,serialNumber:'fixture',
     async open(){
       if(window.transient&&log.includes('closed')){
         window.transient=false;log.push('busy-once');throw new DOMException('starting','NetworkError')
       }
       waiting=[];ready=[];request=null;this.opened=true
     },async claimInterface(){if(window.busyPort)throw new DOMException('claimed','NetworkError')},async close(){this.opened=false;log.push('closed')},
     transferIn(){return ready.length?Promise.resolve(ready.shift()):new Promise(r=>waiting.push(r))},
     async transferOut(ep,chunk){
       if(!chunk.byteLength)return
       const dec=new TextDecoder()
       if(!request){
         const data=new DataView(chunk.buffer,chunk.byteOffset,chunk.byteLength)
         request={cmd:dec.decode(chunk.slice(0,4)),id:data.getUint32(4,true)}
         if(data.getUint32(12,true))return
       }
       const {cmd,id}=request;request=null;log.push(cmd)
       if(cmd==='CNXN'&&window.challenge)packet('AUTH',1,0,'12345678901234567890')
       else if(cmd==='CNXN'||cmd==='AUTH')packet('CNXN',0x01000001,4096,'device::ro.product.model=Demo;features='+(window.v2?'shell_v2':'')+';\0')
       if(cmd==='OPEN'){
         log.push(dec.decode(chunk))
         if(window.lostReply&&dec.decode(chunk).startsWith('root:')){packet('CLSE',0,id);return}
         packet('OKAY',75,id)
         const service=dec.decode(chunk)
         if(service.startsWith('exec:echo'))setTimeout(()=>packet('WRTE',75,id,'MODEL=Demo\nSOC=ac8227l\nANDROID=8.1\nSECTORS=122159104\nSTART=5969920\nLENGTH=116188160\n'),15)
         else if(!window.stall){
           const data=service.startsWith('root:')?(window.restart?'restarting adbd as root\n':'adbd cannot run as root in production builds\n'):service.includes('id -u')?(window.restart?'0\n':'2000\n'):service.includes('dmesg')?'dmesg: Permission denied':'E LibreHU Goodix failure <svg onload=alert(1)>\nSSID: example-NET\n01:02:ff:ff:ff:ff\n'
           const denied=service.includes('dmesg')
           const reply=service.startsWith('shell,v2,raw:')?
             String.fromCharCode(denied?2:1,data.length,0,0,0)+data+String.fromCharCode(3,1,0,0,0,denied?1:0):data
           setTimeout(()=>packet('WRTE',75,id,reply),10)
         }
       }
       if(cmd==='OKAY')setTimeout(()=>packet('CLSE',75,id),15)
     }}
   if(fox){
     const device={configurations:[conf],configurationValue:1,vendorId:0x1234,productId:0x5678,serialNumber:'fixture'}
     window.addEventListener('message',async event=>{
       const q=event.data
       if(event.source!==window||q?.channel!=='__foxWebusb__'||q.dir!=='toContent')return
       const result={success:true,status:'ok'}
       switch(q.method){
         case 'requestDeviceChooser':
           if(!q.params.filters.some(f=>f.classCode===255&&f.subclassCode===66&&f.protocolCode===1))throw Error('wrong filter')
           result.device=device;break
         case 'isAvailable':result.available=!window.missingHost;break
         case 'listDevices':result.devices=[device];break
         case 'openDevice':await fake.open();result.handle=123;break
         case 'claimInterface':break
         case 'closeDevice':await fake.close();break
         case 'bulkTransferOut':{
           const bytes=Uint8Array.from(atob(q.params.data),c=>c.charCodeAt(0))
           await fake.transferOut(q.params.endpoint,bytes);result.bytesWritten=bytes.length;break
         }
         case 'bulkTransferIn':{
           const item=await fake.transferIn()
           result.data=btoa(String.fromCharCode(...new Uint8Array(item.data.buffer)));break
         }
         default:throw Error('unhandled '+q.method)
       }
       window.postMessage({channel:q.channel,dir:'toPage',kind:'response',id:q.id,result},location.origin)
     })
     return
   }
   const usb=new EventTarget()
   usb.requestDevice=async()=>{
     if(window.blocked)throw new DOMException('restricted','SecurityError')
     return fake
   }
   usb.getDevices=async()=>{
     if(window.reenumDenied)throw new DOMException('permission lost','SecurityError')
     return [fake]
   }
   Object.defineProperty(navigator,'usb',{value:usb})
   window.USBConnectionEvent=class extends Event{}
 },!!xpi)
 // Record only the test canvas draws to exercise the local form in a headless browser.
 await p.addInitScript(()=>{
   const draw=CanvasRenderingContext2D.prototype.fillText
   window.testDigits=''
   CanvasRenderingContext2D.prototype.fillText=function(text,...args){
     if(this.canvas.closest('.challenge'))window.testDigits=(window.testDigits+text).slice(-5)
     return draw.call(this,text,...args)
   }
 })
 await p.goto('http://127.0.0.1:'+(process.env.TEST_PORT||3000)+'/')
 await p.click('#via')
 if(xpi){
   console.log('Firefox API check',await p.evaluate(()=>[typeof navigator.usb,typeof USBConnectionEvent]))
   await p.click('.ffhelp summary')
   await p.evaluate(()=>window.missingHost=true)
   await p.click('#usbCheck')
   await p.waitForFunction(()=>document.querySelector('#usbFeedback')?.textContent.includes('ne répond pas'))
   await p.evaluate(()=>window.missingHost=false)
   await p.click('#usbCheck')
   await p.waitForFunction(()=>document.querySelector('#usbFeedback')?.textContent.includes('WebUSB répond'))
 }
 await p.click('#connect')
 await p.waitForSelector('#apply')
 const log=await p.evaluate(()=>window.log)
 console.log(log.map(x=>x.slice(0,20)))
 if(!await p.locator('#apply').count())console.log((await p.locator('.map').textContent()).slice(0,230))
 assert.equal(log.filter(v=>v==='closed').length,1)
 assert.equal(log.filter(v=>v==='OPEN').length,1)
 assert(log.some(v=>v.startsWith('exec:echo')&&v.includes('/sys/block/mmcblk0/size')))
 await p.click('#apply',{timeout:1500})
 assert.equal(await p.locator('#start').inputValue(),'0xB6300000')
 assert.equal(await p.locator('tbody tr').count(),4)
 await p.reload()
 await p.click('[data-tab=logs]')
 await p.click('#capture')
 await p.waitForSelector('#zip')
 const calls=await p.evaluate(()=>window.log)
 assert.equal(calls.filter(v=>v==='OPEN').length,8)
 assert.equal(calls.filter(v=>v==='CNXN').length,1)
 assert.equal(calls.filter(v=>v==='closed').length,1)
 assert.match(await p.innerText('#logStatus'),/5 \/ 6/)
 assert.equal(await p.locator('#lines svg').count(),0)
 assert(calls.findIndex(v=>v.startsWith('root:'))<calls.findIndex(v=>v.startsWith('exec:dmesg')))
 assert((await p.innerText('main')).includes('adb root refusé'))
 const [dl]=await Promise.all([p.waitForEvent('download'),p.click('#zip')])
 const buffer=fs.readFileSync(await dl.path())
 const files=unzipSync(buffer)
 assert.equal(Object.keys(files).length,7)
 assert.equal(JSON.parse(strFromU8(files['manifest.json'])).results[0].status,'denied')
 assert.doesNotMatch(strFromU8(files['logcat-all.txt']),/example-NET|ff:ff/)
 await p.click('#eraseLogs')
 await p.setInputFiles('#openLogsFile',{name:dl.suggestedFilename(),mimeType:'application/zip',buffer})
 await p.fill('#find','goodix')
 await p.waitForFunction(()=>document.querySelector('#count').textContent==='5 lignes')
 await p.selectOption('#source','logcat-all.txt')
 assert.match(await p.innerText('#count'),/^1 /)
 await p.click('#errorsOnly')
 assert.match(await p.innerText('#lines'),/Goodix failure/)
 await p.click('header button[data-lang=en]')
 assert.equal(await p.innerText('h1'),'LibreHU logs')
 await p.selectOption('#logProfile','fm')
 await p.check('#root')
 await p.click('.pcbar summary')
 assert.deepEqual((await p.locator('#cmdList code').allTextContents()).slice(0,2),['adb root','adb wait-for-device'])
 assert.match(await p.innerText('#cmdList'),/adb shell "cat \/proc\/fm"/)
 await p.click('header button[data-lang=fr]')
 await p.reload()
 await p.evaluate(()=>{window.v2=true;window.restart=true})
 await p.click('#capture')
 await p.waitForSelector('#zip')
 assert(await p.evaluate(()=>log.some(v=>v.startsWith('shell,v2,raw:'))))
 assert.equal(await p.evaluate(()=>log.filter(v=>v==='CNXN').length),2)
 assert.equal(await p.evaluate(()=>log.filter(v=>v==='closed').length),2)
 assert.equal(await p.evaluate(()=>log.filter(v=>v.startsWith('root:')).length),1)
 assert(!(await p.innerText('main')).includes('adb root refusé'))
 assert.match(await p.innerText('#logStatus'),/5 \/ 6/)
 await p.click('#private')
 if(await p.locator('#submitLog').count())assert(await p.isDisabled('#submitLog'))
 await p.click('#generate')
 const key=await p.inputValue('#invite')
 const githubOnly=await p.locator('#captcha').count()
 if(githubOnly){
   await p.selectOption('#platform','AC8227L')
   await p.fill('#unitModel','JCAC10003')
   await p.fill('#firmware','Lineage-15.1')
   await p.fill('#nickname','test-driver')
   await p.fill('#description','Audio cuts out')
   await p.check('#consent')
   await p.fill('#captcha','wrong')
   assert(await p.isDisabled('#seal'))
   await p.click('#reloadChallenge')
   assert.equal(await p.inputValue('#captcha'),'')
   await p.fill('#captcha',await p.evaluate(()=>testDigits))
 }
 await p.check('#consent')
 const [enc]=await Promise.all([p.waitForEvent('download'),p.click('#seal')])
 const encrypted=fs.readFileSync(await enc.path())
 assert.equal(encrypted.subarray(0,4).toString(),'LHU1')
 assert(!encrypted.includes('Goodix'))
 assert(!encrypted.includes('test-driver'))
 assert(!encrypted.includes(key))
 await p.click('#closeSend')
 await p.reload()
 await p.setInputFiles('#openLogsFile',{name:enc.suggestedFilename(),mimeType:'application/octet-stream',buffer:encrypted})
 await p.fill('#secret',key)
 await p.click('#decrypt')
 await p.waitForSelector('#lines')
 assert.match(await p.innerText('#lines'),/Goodix/)
 if(githubOnly){
   const [packed]=await Promise.all([p.waitForEvent('download'),p.click('#packReport')])
   const payload=fs.readFileSync(await packed.path())
   const manifest=unzipSync(payload)
   assert.equal(Object.keys(manifest).length,1)
   const path=Object.keys(manifest)[0]
   assert.match(path,/^reports\/AC8227L\/JCAC10003\/lineage-15\.1\/[0-9-]+_[0-9a-f]{16}\.lhu$/)
   assert.deepEqual(Buffer.from(manifest[path]),encrypted)
   assert(!payload.includes(key))
   await p.click('#eraseLogs')
   assert.equal(await p.locator('#packReport').count(),0)
   await p.setInputFiles('#openLogsFile',{name:'reports.zip',mimeType:'application/zip',buffer:payload})
   await p.click('[data-received]')
   await p.fill('#secret',key)
   await p.click('#decrypt')
   await p.waitForSelector('#issueSummary')
   assert.match(await p.innerText('#issueSummary'),/test-driver/)
   console.log('Verified CAPTCHA, private filing path, encrypted-only ZIP and reader round trip')
 }
 await p.reload()
 await p.uncheck('#root')
 await p.evaluate(()=>window.stall=true)
 await p.click('#capture')
 await p.waitForFunction(()=>document.querySelector('#logStatus').textContent.includes('dmesg.txt'))
 await p.click('#stopLogs')
 await p.waitForSelector('#capture')
 assert.equal(await p.evaluate(()=>log.filter(v=>v==='closed').length),1)
 assert.equal(await p.locator('#zip').count(),0)
 if(!xpi){
   await p.reload()
   await p.evaluate(()=>window.blocked=true)
   await p.click('#capture')
   await p.waitForSelector('.logform .warning')
   assert.match(await p.innerText('.logform'),/pick · SecurityError/)
   await p.evaluate(()=>{window.blocked=false;window.busyPort=true})
   await p.click('#capture')
   await p.waitForFunction(()=>document.querySelector('.logform').textContent.includes('DeviceBusyError'))
   assert.match(await p.innerText('.logform'),/adb kill-server/)
   await p.reload()
   await p.evaluate(()=>{window.challenge=true;window.lostReply=true;window.transient=true;window.restart=true})
   await p.click('#capture')
   await p.waitForSelector('#zip',{timeout:14000})
   const restart=await p.evaluate(()=>window.log)
   assert(restart.includes('busy-once'))
   assert.equal(restart.filter(m=>m==='AUTH').length,2)
   assert.equal(restart.filter(m=>m.startsWith('root:')).length,1)
   assert.equal(restart.filter(m=>m.includes('id -u')).length,1)
   await p.reload()
   await p.evaluate(()=>{window.restart=true;window.reenumDenied=true})
   await p.click('#capture')
   await p.waitForSelector('#skipRoot')
   assert.match(await p.innerText('.logform'),/reconnect · SecurityError/)
   await p.click('#skipRoot')
   await p.waitForSelector('#zip')
   assert.equal(await p.isChecked('#root'),false)
   assert.equal(await p.evaluate(()=>log.filter(m=>m.startsWith('root:')).length),1)
   console.log('Verified USB policy refusal, busy interface, AUTH, lost root reply, reconnect retry and root-free fallback')
 }
 assert.deepEqual(errors,[])
 console.log('Verified WebUSB capture, denial, ZIP, masking, import, search, EN, root recipe and cancellation')
 await b.close()
})().catch(err=>{console.error(err.message);process.exit(1)})
