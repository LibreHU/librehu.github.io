import './lk.js'
import {check} from './core.mjs'
// Allow only complete stock partitions with a known build.
// The output digest pins the five reviewed changes in the reduced boot-mode patch.
const builds={
 '24db8e07b8963986dbc3e8887a17cfdfc9c94da1884762e7a96a23f7c17c1e8c':['JAC_829C1 · 21R7','59e971adb9948ac093ae6f2e22e119b85ba274896bde0d80adc81e6689ff91b4'],
 'aa19c9e66a743605c54152a22e0b3f83971a490babab53b942c26a3f9c52e8eb':['JAC_8229C2 · 80R6','abfbbc9d34f1895a74705689a5407916bc4510bdeb03b35c1226a2d6f39224bc']
}
export const supportedBuilds=Object.entries(builds).map(([hash,[name]])=>({hash,name}))
const sha=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('')
export async function identify(file){
  const raw=file.size===0x60000
  check(raw || file.size>=0x1d00000,'size')
  if(!raw){
    const header=await file.slice(512,520).text()
    check(header==='EFI PART','gpt')
  }
  const pos=raw?0:0x1ca0000
  const bytes=new Uint8Array(await file.slice(pos,pos+0x60000).arrayBuffer())
  const hash=await sha(bytes)
  const build=builds[hash]
  return {bytes,hash,build}
}
export async function patch(info){
  const {bytes,hash}=info
  check(builds[hash] && await sha(bytes)===hash,'unknown')
  const lk=new globalThis.LKPatch.LK(bytes)
  globalThis.LKPatch.patch(lk)
  lk.apply()
  const digest=await sha(lk.data)
  check(lk.edits.length===5 && digest===builds[hash][1],'output')
  return {digest,bytes:lk.data}
}
