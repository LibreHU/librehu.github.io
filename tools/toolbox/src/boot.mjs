import LKPatch from '../../../assets/lkpatch.js'
import {check} from './core.mjs'
// The engine of lkpatch.py in the browser: assets/lkpatch.js, the file of the site's LK patch page, which makes the
// same files as the script. Options are the script's: --keep-orange (keep), --check (check), -o (the output name,
// handled by the page). Only complete stock LKs of a known build are accepted, and the output digest of each option
// is pinned (computed with lkpatch.py from the stock LKs; the engine gives the same bytes).
const builds={
 '24db8e07b8963986dbc3e8887a17cfdfc9c94da1884762e7a96a23f7c17c1e8c':{name:'JAC_829C1 · 21R7',out:{
  full:'c20ac8231a65b62074fe1d324837e710a38246ab489faa6c3a745bc1c89c8336',
  keep:'e5082b6d1c2c415b45d653cdc3c475826f762b0cfc82a18319c4754d1a17a21c'}},
 'aa19c9e66a743605c54152a22e0b3f83971a490babab53b942c26a3f9c52e8eb':{name:'JAC_8229C2 · 80R6',out:{
  full:'3f06d7b75461620b0afd4fbf70f20c423bb9865a8ebf01473a8075be54bb83f8',
  keep:'bf21f89c5a4915483f6924a09ed18f16c66698d3d5dc7f2ffd526151db9e44aa'}}
}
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
  return {bytes,hash,build:build&&[build.name],kind:inp.kind,offset:inp.offset,size:inp.size}
}
// -o of lkpatch.py: a file name only; empty = the default. Same refusals as the script.
export function outputName(name,info){
  const out=String(name||'').trim().split(/[\\/]/).pop()||defaultName
  check(!info?.name||out!==info.name,'same')
  check(!(info?.kind==='backup'&&out==='lk-stock.bin'),'stock')
  return out
}
// keep = --keep-orange, only = --check (the changes are found and listed, no file is made).
export async function patch(info,{keep=false,only=false,name=defaultName}={}){
  const {bytes,hash}=info
  check(builds[hash] && await sha(bytes)===hash,'unknown')
  const lk=new LKPatch.LK(bytes)
  let res
  try{res=LKPatch.patch(lk,keep)}catch(e){throw engineError(e)}
  const edits=lk.edits.map(({va,en,fr})=>({va,en,fr}))
  const inp={kind:info.kind||'lk',offset:info.offset,size:info.size}
  const log=outSha=>LKPatch.report({input:info.name||'lk.bin',inp,stockSha:hash,lk,info:res,check:only,output:name,outSha})
  if(only)return {check:true,edits,log:log('')}
  lk.apply()
  const digest=await sha(lk.data)
  check(digest===builds[hash].out[keep?'keep':'full'],'output')
  return {digest,bytes:lk.data,edits,log:log(digest),name,keep}
}
