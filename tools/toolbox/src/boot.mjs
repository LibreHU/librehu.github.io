import LKPatch from '../../../assets/lkpatch.js'
import {check} from './core.mjs'
import {builds} from './lk-builds.mjs'
// The engine of lkpatch.py in the browser: assets/lkpatch.js, the file of the site's LK patch page, which makes the
// same files as the script. Options are the script's: --keep-orange (keep), --keep-counter (counter), --logo-wait
// (logo), --check (only), -o (the output name, handled by the page). Only complete stock LKs of a known build are
// accepted, and the output digest of each option set is pinned (lk-builds.mjs, computed with lkpatch.py).
export const supportedBuilds=Object.entries(builds).map(([hash,{name}])=>({hash,name}))
// The output name of lkpatch.py when -o is not given.
export const defaultName='lk-librehu.bin'
const sha=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('')
// Error of the engine (its English and French text) as an Error the page can show.
function engineError(e){
  const err=new Error('engine')
  err.detail=e&&e.en?{en:e.en,fr:e.fr||e.en}:{en:String(e&&e.message||e),fr:String(e&&e.message||e)}
  return err
}
// An LK image, or an eMMC backup from 0x0 whose GPT gives the LK partition (as lkpatch.py). Only that slice is read.
export async function identify(file){
  let inp
  try{
    inp=await LKPatch.readInput((offset,length)=>file.slice(offset,offset+length).arrayBuffer().then(b=>new Uint8Array(b)),file.size)
  }catch(e){throw engineError(e)}
  const bytes=new Uint8Array(inp.data)
  const hash=await sha(bytes)
  const build=builds[hash]
  return {bytes,hash,build:build&&[build.name],soc:build?.soc,opts:build?.opts,lk2:inp.lk2,kind:inp.kind,offset:inp.offset,size:inp.size}
}
// -o of lkpatch.py: a file name only; empty = the default. Same refusals as the script.
export function outputName(name,info){
  const out=String(name||'').trim().split(/[\\/]/).pop()||defaultName
  check(!info?.name||out!==info.name,'same')
  check(!(info?.kind==='backup'&&out==='lk-stock.bin'),'stock')
  return out
}
// Options that change nothing in this LK (no such screen or counter) are dropped, as the page greys them.
export async function patch(info,{keep=false,counter=false,logo=false,only=false,name=defaultName}={}){
  const {bytes,hash}=info
  check(builds[hash] && await sha(bytes)===hash,'unknown')
  const {opts,out}=builds[hash]
  const set=(keep?'o':'')+(counter?'c':'')+(logo?'w':'')
  const used=[...set].filter(c=>opts.includes(c)).join('')
  const lk=new LKPatch.LK(bytes)
  let res
  try{res=LKPatch.patch(lk,{keepOrange:used.includes('o'),keepCounter:used.includes('c'),logoWait:used.includes('w')})}catch(e){throw engineError(e)}
  const edits=lk.edits.map(({va,en,fr})=>({va,en,fr}))
  const inp={kind:info.kind||'lk',offset:info.offset,size:info.size,lk2:info.lk2}
  const log=outSha=>LKPatch.report({input:info.name||'lk.bin',inp,stockSha:hash,lk,info:res,check:only,output:name,outSha})
  if(only)return {check:true,edits,log:log('')}
  lk.apply()
  const digest=await sha(lk.data)
  check(digest===out[used],'output')
  return {digest,bytes:lk.data,edits,log:log(digest),name,keep}
}
