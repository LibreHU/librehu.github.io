export const devices = {
  jc: {name:'JCAC10003', soc:'AC8227L', chip:'MT8127', start:0xb6300000n, total:0xe90000000n, tail:0x80000n},
  uj: {name:'UJC201', soc:'AC8257', chip:'MT6761', start:0x1a0000000n, total:0x1d1e000000n, tail:0x3b04200n},
  other: {name:'eMMC', soc:'', chip:''}
}
export const hex = n=>'0x'+n.toString(16).toUpperCase()
export const check = (v,code='format')=>{if(!v)throw Error(code)}
export function number(text, unit='B'){
  let s=String(text).trim()
  check(/^(?:0x[0-9a-f]{1,16}|[0-9]{1,20})$/i.test(s),'number')
  let n=BigInt(s)*(unit==='LBA'?512n:1n)
  check(n>0n && n<=0x7fffffffffffffffn && n%512n===0n,'aligned')
  return n
}
export function plan({id,total,start,length}){
  let d=devices[id]
  for(const n of [total,start,...(length==null?[]:[length])])check(typeof n==='bigint' && n>0n && n%512n===0n,'aligned')
  check(d && start<total && start>=0x100000n,'order')
  if(id!=='other')check(start===d.start,'profile')
  check(!length || start+length<=total,'bounds')
  const rows=[]
  function add(name,region,offset,bytes) {
    check(bytes>0n && offset>=0n && (region!=='USER'||offset+bytes<=total),'bounds')
    rows.push({name,region:'EMMC_'+region,offset,bytes,end:offset+bytes-1n})
  }
  if(id!=='other')add('preloader.bin','BOOT_1',0n,id==='jc'?0x40000n:0x400000n)
  add('emmc_user.bin','USER',0n,start)
  if(id==='jc')add('recovery.img','USER',0x3b00000n,0x1000000n)
  if(id==='uj')add('boot2.bin','BOOT_2',0n,0x400000n)
  let tail=0n
  if(length && d.tail && total-start-length===d.tail){
    tail=d.tail
    add(id==='jc'?'sgpt.bin':'end_of_disk.bin','USER',total-tail,tail)
  }
  return {id,start,total,length,tail,rows,volume:rows.reduce((s,r)=>s+r.bytes,0n)}
}
export function scatter(txt){
  check(txt.length<1048576 && !txt.includes('\0'))
  const sections=txt.replace(/\r/g,'').split(/^\s*-\s*partition_index\s*:/im)
  const fields=(s)=>{
    const f=Object.create(null)
    for(const m of s.matchAll(/^\s*([\w]+)\s*:[ \t]*([^#\n]*)/gm)){
      let key=m[1].toLowerCase()
      check(!Object.hasOwn(f,key))
      f[key]=m[2].trim()
    }
    return f
  }
  const main=fields(sections.shift()), parts=sections.map(fields)
  check(main.storage?.toUpperCase()==='EMMC' && parts.length>0 && parts.length<1024,'scatter')
  const pick=name=>parts.filter(p=>p.partition_name?.toLowerCase()===name)
  const users=pick('userdata'),u=users[0]
  check(users.length===1 && u.region==='EMMC_USER','scatter')
  const start=number(u.physical_start_addr)
  check(!u.linear_start_addr||start===number(u.linear_start_addr),'scatter')
  const length=number(u.partition_size)
  let id='other'
  if(/^8227l_demo$/i.test(main.project)&&main.platform==='MT8127'&&start===devices.jc.start){
    const r=pick('recovery')
    if(r.length===1 && r[0].region==='EMMC_USER' && number(r[0].physical_start_addr)===0x3b00000n && number(r[0].partition_size)===0x1000000n)id='jc'
  }
  if(/^ac8257_demo$/i.test(main.project)&&main.platform==='MT6761'&&start===devices.uj.start)id='uj'
  return {id,start,length,parts:parts.length}
}
export const reportCmd = 'echo "MODEL=$(getprop ro.product.model)"; echo "SOC=$(getprop ro.board.platform)"; echo "ANDROID=$(getprop ro.build.version.release)"; echo "SECTORS=$(cat /sys/block/mmcblk0/size)"; for p in /sys/block/mmcblk0/mmcblk0p*; do if grep -qi "^PARTNAME=userdata$" "$p/uevent"; then echo "START=$(cat "$p/start")"; echo "LENGTH=$(cat "$p/size")"; fi; done'
export function report(text){
  check(text.length<=16384,'adb')
  let f=Object.create(null)
  for(const s of text.split(/\r?\n/)){
    const m=/^(MODEL|SOC|ANDROID|SECTORS|START|LENGTH)=(.*)$/.exec(s.trim())
    if(m){check(!Object.hasOwn(f,m[1]),'adb');f[m[1]]=m[2].trim()}
  }
  check(f.SECTORS && f.START && f.LENGTH,'adb')
  const total=number(f.SECTORS,'LBA'),start=number(f.START,'LBA'),length=number(f.LENGTH,'LBA')
  const id=/^(?:ac8227l|mt8127)$/i.test(f.SOC)&&start===devices.jc.start?'jc':
    /^(?:ac8257|mt6761)$/i.test(f.SOC)&&start===devices.uj.start?'uj':'other'
  plan({id,total,start,length})
  return {id,total,start,length,model:f.MODEL||'—',soc:f.SOC||'—',android:f.ANDROID||'—'}
}
export function verifyFiles(p,files){
  const count=new Map()
  for (const f of files)count.set(f.name,(count.get(f.name)||0)+1)
  return Array.from(files,f=>{
    const ref=p.rows.find(r=>r.name===f.name)
    return {name:f.name,size:f.size,code:count.get(f.name)>1?'duplicate':!ref?'unlisted':ref.bytes===BigInt(f.size)?'ok':'mismatch',expected:ref?.bytes}
  })
}
export const csv = p=>['File,Region,Start Address,Length,Last Byte (inclusive)',...p.rows.map(r=>[r.name,r.region,hex(r.offset),hex(r.bytes),hex(r.end)].join(','))].join('\r\n')+'\r\n'
export function xml(p){
  const chip=devices[p.id].chip
  check(chip,'profile')
  let items=p.rows.map((r,i)=>'      <readback-rom-item readback-index="'+i+'" readback-enable="true" readback-flag="NUTL_READ_PAGE_ONLY" start-address="'+hex(r.offset)+'" readback-length="'+hex(r.bytes)+'" addr-flag="NUTL_ADDR_LOGICAL" part-id="'+({EMMC_BOOT_1:1,EMMC_BOOT_2:2,EMMC_USER:8})[r.region]+'">'+r.name+'</readback-rom-item>')
  return ['<?xml version="1.0" encoding="UTF-8" ?>','<flashtool-config version="2.0">','  <general><chip-name>'+chip+'</chip-name><storage-type>EMMC</storage-type></general>','  <commands><readback>','    <physical-readback is-physical-readback="false" />','    <readback-list>',...items,'    </readback-list>','  </readback></commands>','</flashtool-config>'].join('\r\n')
}
