import test from 'node:test'
import assert from 'node:assert/strict'
import {report,plan,devices,number,scatter,xml,csv,verifyFiles} from './src/core.mjs'
import {identify,patch,outputName,defaultName} from './src/boot.mjs'
import {builds} from './src/lk-builds.mjs'
function example(id){
 const {start,total,tail}=devices[id]
 return {id,start,total,length:total-start-tail}
}
test('AC8227L: user data excluded, end is inclusive',()=>{
 const p=plan(example('jc'))
 assert.equal(p.rows[1].end,0xb62fffffn)
 assert.equal(p.rows[3].offset,0xe8ff80000n)
 assert.equal(p.rows[2].offset,0x3b00000n)
 assert.equal(p.volume,p.start+0x1000000n+0xc0000n)
 assert.match(xml(p),/readback-length="0xB6300000"/)
 assert.equal(csv(p).trim().split('\n').length,5)
})
test('AC8257: tail starts exactly after userdata, for either boot size',()=>{
 const p=plan(example('uj'))
 assert.equal(p.rows[3].offset,0x1d1a4fbe00n)
 assert.equal(p.rows[3].end,0x1d1dffffffn)
 assert.equal(p.rows[3].bytes,0x3b04200n)
 assert.match(xml(p),/part-id="2">boot2.bin/)
})
test('never read across userdata in a declared plan',()=>{
 for(const id of ['jc','uj']){
  const a=example(id)
  for(const delta of [-512n,0n,512n]){
   const p=plan({...a,length:a.length+delta})
   assert.equal(p.rows.length,delta===0n?4:3)
   assert(p.rows.every(r=>r.region!=='EMMC_USER'||r.end<p.start||r.offset>=p.start+p.length))
  }
  assert.equal(plan({...a,length:null}).tail,0n)
  assert.throws(()=>plan({...a,length:a.total}))
  assert.throws(()=>plan({...a,start:a.start+512n}))
 }
})
test('refuse invalid numeric inputs, support values beyond 32 bits',()=>{
 for(const x of ['0','-1','1.2','1e9','512 MB','0xffff','0x0','1;','0x',''])assert.throws(()=>number(x))
 assert.equal(number('244252672','LBA'),0x1d1e000000n)
 assert.equal(number('0x1d1e000000'),0x1d1e000000n)
})
test('generic mode does not infer flash regions or emit XML',()=>{
 const p=plan({...example('uj'),id:'other'})
 assert.equal(p.rows.length,1)
 assert.throws(()=>xml(p))
 assert.equal(verifyFiles(p,[{name:'emmc_user.bin',size:0x1a0000000}])[0].code,'ok')
 assert.equal(verifyFiles(p,[{name:'emmc_user.bin',size:0}])[0].code,'mismatch')
})
test('scatter input is restricted to an unambiguous user partition',()=>{
 const fixture='  storage: EMMC\n- partition_index: SYS2\n  partition_name: userdata\n  region: EMMC_USER\n  physical_start_addr: 0x12000000\n  partition_size: 0x20000000'
 assert.equal(scatter(fixture).start,0x12000000n)
 for(const x of [fixture+fixture,fixture.replace('EMMC_USER','EMMC_BOOT_1'),fixture.replace('EMMC','UFS'),fixture.replace('userdata','cache'),''])assert.throws(()=>scatter(x))
})
test('ADB diagnostic parsing uses 512-byte sectors',()=>{
 const data='MODEL=Sample\nSOC=ac8227l\nANDROID=8.1\nSECTORS=122159104\nSTART=5969920\nLENGTH=116188160'
 assert.equal(plan(report(data)).rows[3].offset,0xe8ff80000n)
 assert.throws(()=>report(data+'\nSTART=5969920'))
 assert.throws(()=>report('MODEL=X'))
 assert.equal(report(data.replace('ac8227l','other')).id,'other')
})
test('reject truncated dumps and unknown LK',async()=>{
 await assert.rejects(identify(new Blob(['x'])))
 // neither an LK image nor a backup with a GPT: refused with the engine's text (as lkpatch.py)
 await assert.rejects(identify(new Blob([new Uint8Array(0x60000)])),e=>e.message==='engine'&&/no GPT/.test(e.detail.en))
 // an LK image of no known build: identified, never patched
 const lk=new Uint8Array(0x60000),dv=new DataView(lk.buffer)
 dv.setUint32(0,0x58881688,true);dv.setUint32(4,0x5fe00,true);lk.set([0x6c,0x6b],8)
 lk.set(new TextEncoder().encode('ac8227l/platform.c'),0x300)
 const result=await identify(new Blob([lk]))
 assert.equal(result.build,undefined)
 await assert.rejects(patch(result),/unknown/)
 await assert.rejects(patch(result,{keep:true,only:true}),/unknown/)
})
test('LK builds: one pinned digest per option set, all different',()=>{
 for(const [hash,b] of Object.entries(builds)){
  assert.match(hash,/^[0-9a-f]{64}$/)
  assert.equal(b.opts.includes('w'),b.soc==='ac8227l')
  const sets=Object.keys(b.out),digests=Object.values(b.out)
  assert.equal(sets.length,2**b.opts.length)
  assert.ok(sets.every(s=>[...s].every(c=>b.opts.includes(c))))
  assert.equal(new Set([hash,...digests]).size,digests.length+1)
  assert.ok(digests.every(d=>/^[0-9a-f]{64}$/.test(d)))
 }
})
test('LK options: -o refusals of lkpatch.py',()=>{
 assert.equal(outputName('',{name:'lk.bin',kind:'lk'}),defaultName)
 assert.equal(outputName('  dir/my-lk.bin ',{name:'lk.bin',kind:'lk'}),'my-lk.bin')
 assert.throws(()=>outputName('lk.bin',{name:'lk.bin',kind:'lk'}),/same/)
 assert.throws(()=>outputName('lk-stock.bin',{name:'emmc.bin',kind:'backup'}),/stock/)
 assert.equal(outputName('lk-stock.bin',{name:'lk.bin',kind:'lk'}),'lk-stock.bin')
})
import {profiles,planLogs,prepareRoot,live,redact,archive,readZip,desktop,classify} from './src/logs.mjs'
import {zipSync,strToU8} from 'fflate'
test('ADB reads run after a single root and wait-for-device pair',()=>{
  for(const name of Object.keys(profiles)){
    {
      const plan=planLogs(name)
      assert.equal(plan.length,new Set(plan.map(r=>r.file)).size)
      for(const {cmd,file} of plan){
        assert.doesNotMatch(cmd,/[><"$`]|\b(rm|cp|reboot|kill|chmod|setprop|mount|pull|push|root)\b|\b(?:logcat|dmesg)\b[^;|]* -[cGP]\b/)
        assert.doesNotMatch(cmd,/\bsu\b/)
        assert.match(desktop(cmd,file),/^adb shell "[^"]+" > [a-z0-9._-]+\.txt$/)
      }
    }
  }
  assert(planLogs('basic').some(r=>r.cmd.includes('activity service org.librehu.service')))
  assert.deepEqual(prepareRoot,['adb root','adb wait-for-device'])
  assert.deepEqual(live,['adb logcat -v threadtime > logcat-live.txt','adb shell "dmesg -w" > dmesg-live.txt'])
})
test('masking sensitive values, permissions and empty output',()=>{
  const text=redact('LibreHU\n[ro.serialno]: [XYZ]\nSSID: my wifi\n+33612345678\n01:02:ff:ff:ff:ff\ntest@example.org\n192.168.10.1\n48.234567,2.567890')
  assert.match(text,/LibreHU/)
  assert.doesNotMatch(text,/XYZ|my wifi|612345678|ff:ff|example.org|168.10|234567/)
  assert.equal(classify('cat: failed: Permission denied','',null),'denied')
  assert.equal(classify('','',0),'empty')
  assert.equal(classify('','unknown',1),'error')
  assert.equal(classify('valid','',0),'ok')
})
test('ZIP text round trip with manifest, unsupported or out-of-scope files rejected',()=>{
  const row={file:'test.txt',text:'é <script>',status:'ok'}
  const items=readZip(archive([row],{profile:'basic'}))
  assert.equal(items.find(i=>i.file===row.file).text,row.text)
  const manifest=JSON.parse(items.find(i=>i.file==='manifest.json').text)
  assert.equal(manifest.profile,'basic')
  assert.equal(manifest.results[0].text,undefined)
  assert.throws(()=>readZip(zipSync({'../test.txt':strToU8('X'),'dump.bin':strToU8('X')})))
  assert.throws(()=>readZip(new Uint8Array(4)))
})
import {folder,validFolder,infer} from './src/report.mjs'
test('device and firmware sorting uses safe paths and no nickname or description',()=>{
  const info=infer([{file:'versions.txt',text:'lineage-15.1\nrom\nJCAC10003\nac8227l'}])
  assert.equal(folder({...info,nickname:'sample',description:'bug'}),'AC8227L/JCAC10003/lineage-15.1')
  assert.equal(folder(infer([{file:'versions.txt',text:'\nFW 4.9\nujc201\nac8257'}])),'AC8257/UJC201/fw-4.9')
  assert(validFolder('AC8257/UJC201/fw-4.9'))
  for(const path of ['OTHER/../test','OTHER//test','OTHER/XYZ/../name','OTHER/XYZ/test%2F','AC8257/XYZ/.git'])assert(!validFolder(path))
})
import {pcScript} from './src/logs.mjs'
test('PC downloads are fixed local reads and honor root selection',()=>{
  for(const name of Object.keys(profiles))for(const windows of [true,false]){
    const raw=pcScript(name,true,windows).replaceAll('adb.exe','adb').replaceAll('\r','')
    assert.match(raw,/adb root\nadb wait-for-device/)
    assert.equal(raw.match(/adb root/g).length,1)
    assert.equal(raw.match(/adb shell/g).length,planLogs(name).length)
    assert.doesNotMatch(raw,/\bsu\b|https?:|\bpush\b|\bcurl\b/)
    assert.doesNotMatch(pcScript(name,false,windows),/\broot\b/)
  }
})
import {reportPath} from './src/report.mjs'
import {repositoryZip} from './src/logs.mjs'
import {newCode,receiptCode,ticketFor} from './src/private.mjs'
test('private repository ZIP exposes only well-formed file names and opens one selected file',()=>{
  const path='reports/AC8257/UJC201/fw-1/2026-03-20_1234567890abcdef.lhu'
  const sample=strToU8('LHU1test')
  const rows=repositoryZip(zipSync({['LibreHU-diagnostics-main/'+path]:sample,
    ['../'+path]:sample,'private.txt':sample,[path.replace('03-20','02-31')]:sample,
    [path.replace('fw-1','..')]:sample}))
  assert.deepEqual(rows.paths,[path])
  assert.equal(reportPath(path).model,'UJC201')
  assert.equal(reportPath(path).firmware,'fw-1')
  assert.deepEqual(rows.read(path),sample)
  assert.throws(()=>rows.read('private.txt'))
  const api=repositoryZip(zipSync({['LibreHU-LibreHU-diagnostics-'+('a'.repeat(40))+'/'+path]:sample,
    ['unknown-LibreHU-diagnostics-main/'+path]:sample}))
  assert.deepEqual(api.paths,[path])
  assert.deepEqual(api.read(path),sample)
})
test('receipt import requires a matching reference and secret',async()=>{
  const code=newCode()
  const ref=await ticketFor(code)
  const file=content=>new Blob(['LibreHU · '+ref+'\r\nExpiration UTC\r\n\r\n'+content+'\r\n'])
  assert.equal(await receiptCode(file(code)),code)
  await assert.rejects(receiptCode(file(newCode())))
  await assert.rejects(receiptCode(file('')))
})

import {filingPath} from './src/report.mjs'
test('private filing uses validated, normalized metadata only',()=>{
  const issue={family:'AC8227L',model:'jcac10003',firmware:'Test 1',nickname:'test',description:'UI'}
  const path=(patch={},masked=true)=>filingPath([{file:'manifest.json',text:JSON.stringify({masked,issue:{...issue,...patch}})},{file:'signalement.txt'}],'0123456789abcdef',new Date('2026-03-01T10:00:00Z'))
  assert.equal(path(),'reports/AC8227L/JCAC10003/test-1/2026-03-01_0123456789abcdef.lhu')
  for(const item of [{model:'..'},{family:'other/secret'},{model:'CON'},{description:' '},{nickname:''},{firmware:'../'}])assert.equal(path(item),null)
  assert.equal(path({},false),null)
  const rows=[{file:'manifest.json',text:JSON.stringify({masked:true,issue,start:'2026-03-01T22:00:00Z'})},{file:'signalement.txt'}]
  assert.equal(filingPath(rows,'0123456789abcdef',new Date('2026-03-02T00:01:00Z')),path())
})

import {publish} from './src/github.mjs'
const target='https://api.github.com/repos/LibreHU/LibreHU-diagnostics'
const metadata={id:1503825869,full_name:'LibreHU/LibreHU-diagnostics',private:true,visibility:'private',
  default_branch:'main',permissions:{push:true}}
const sample={path:'reports/AC8227L/JCAC10003/los/2026-12-20_1234567890abcdef.lhu',
  bytes:new Uint8Array(Buffer.concat([Buffer.from('LHU1'),Buffer.alloc(50000,203)]))}
test('GitHub only accepts a classified encrypted report in the original private repository',async()=>{
  for(const override of [{id:1},{private:false},{visibility:'public'},{archived:true},{disabled:true},
    {permissions:{push:false}},{default_branch:'dev'},{full_name:'someone/else'}]){
    let calls=0
    await assert.rejects(publish(sample,'test',async url=>{
      calls++;assert.equal(url,target)
      return Response.json({...metadata,...override})
    }),/access/)
    assert.equal(calls,1)
  }
  for(const invalid of [{path:'../report'},{bytes:new Uint8Array(100)},{bytes:new Uint8Array(12582913)}])
    await assert.rejects(publish({...sample,...invalid},'test',()=>assert.fail()),/invalid/)
  for(const [status,reason] of [[401,/auth/],[403,/access/],[404,/access/],[429,/limit/]])
    await assert.rejects(publish(sample,'test',async()=>new Response(null,{status})),reason)
})
test('GitHub requests contain ciphertext only and never update an existing file',async()=>{
  const result=await publish(sample,'test',async(url,options)=>{
    assert.equal(options.headers.Authorization,'Bearer test')
    assert.equal(options.redirect,'error')
    assert.equal(options.credentials,'omit')
    assert.equal(options.referrerPolicy,'no-referrer')
    if(url===target)return Response.json(metadata)
    assert.equal(url,target+'/contents/'+sample.path)
    assert.equal(options.method,'PUT')
    const data=JSON.parse(options.body)
    assert.equal(data.branch,'main')
    assert.equal(data.sha,undefined)
    assert.equal(data.content,Buffer.from(sample.bytes).toString('base64'))
    assert.equal(data.committer.email,'librehu@proton.me')
    return Response.json({content:{path:sample.path,size:sample.bytes.length},commit:{sha:'a'.repeat(40)}},{status:201})
  })
  assert.equal(result.ticket,'1234567890abcdef')
  assert.equal(result.commit,'a'.repeat(40))
})
test('GitHub retries compare the exact encrypted bytes before reporting success',async()=>{
  for(const status of [0,201,409,422]){
    for(const same of [true,false]){
      let writes=0
      const operation=publish(sample,'test',async(url,{method})=>{
        if(url===target)return Response.json(metadata)
        if(method==='PUT'){
          writes++
          if(!status)throw Error('timeout')
          return Response.json({},{status})
        }
        assert.equal(url,target+'/contents/'+sample.path+'?ref=main')
        return new Response(same?sample.bytes:sample.bytes.slice(1))
      })
      if(same)assert.equal((await operation).path,sample.path)
      else await assert.rejects(operation,/conflict/)
      assert.equal(writes,1)
    }
  }
})
