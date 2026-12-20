// Invitations contain 256 random bits. Only a domain-separated digest reaches the relay.
export function newCode(){
  return Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('')
}
export async function proof(code){
  if(!/^[a-f0-9]{64}$/.test(code))throw Error('invalid')
  const bytes=new TextEncoder().encode('LibreHU upload v1/'+code)
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('')
}
async function key(code){
  if(!/^[a-f0-9]{64}$/.test(code))throw Error('invalid')
  const raw=Uint8Array.from(code.match(/../g),v=>parseInt(v,16))
  return crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt'])
}
export async function seal(data,code){
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const body=await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(code),data)
  const out=new Uint8Array(body.byteLength+16)
  out.set(new TextEncoder().encode('LHU1'));out.set(iv,4);out.set(new Uint8Array(body),16)
  return out
}
export async function unseal(bytes,code){
  if(new TextDecoder().decode(bytes.subarray(0,4))!=='LHU1')throw Error('format')
  return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(4,16)},await key(code),bytes.subarray(16)))
}
export async function ticketFor(code){
  const token=await proof(code)
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))
  return Array.from(new Uint8Array(bytes).subarray(0,8),v=>v.toString(16).padStart(2,'0')).join('')
}
export async function receiptCode(file){
  if(!file||file.size>4096)throw Error('receipt')
  const rows=(await file.text()).split(/\r?\n/)
  const code=rows[3]?.trim()
  if(rows[0]?.trim()!=='LibreHU · '+await ticketFor(code))throw Error('receipt')
  return code
}
