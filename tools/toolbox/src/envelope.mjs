// The private reading key is generated and used only on the maintainer's computer.
import {newCode,seal,unseal,ticketFor} from './private.mjs'
const rsa={name:'RSA-OAEP',hash:'SHA-256'}
const encode=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes)))
const decode=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0))
const marker=new TextEncoder().encode('LHU2')
export const isEnvelope=bytes=>bytes.length>292&&marker.every((v,i)=>bytes[i]===v)
export async function makeReader(){
  const keys=await crypto.subtle.generateKey({...rsa,modulusLength:2048,publicExponent:new Uint8Array([1,0,1])},true,['encrypt','decrypt'])
  return {recipient:encode(await crypto.subtle.exportKey('spki',keys.publicKey)),reader:encode(await crypto.subtle.exportKey('pkcs8',keys.privateKey))}
}
export async function wrapReport(data,recipient){
  const key=await crypto.subtle.importKey('spki',decode(recipient),rsa,false,['encrypt'])
  if(key.algorithm.modulusLength!==2048)throw Error('key')
  const code=newCode()
  const wrapped=await crypto.subtle.encrypt({name:rsa.name},key,new TextEncoder().encode(code))
  const payload=await seal(data,code)
  const bytes=new Uint8Array(260+payload.length)
  bytes.set(marker);bytes.set(new Uint8Array(wrapped),4);bytes.set(payload,260)
  return {bytes,ticket:await ticketFor(code)}
}
export async function unwrapReport(bytes,reader,ticket=''){
  if(!isEnvelope(bytes))throw Error('format')
  const key=await crypto.subtle.importKey('pkcs8',decode(reader),rsa,false,['decrypt'])
  const code=new TextDecoder().decode(await crypto.subtle.decrypt({name:rsa.name},key,bytes.slice(4,260)))
  if(ticket&&ticket!==await ticketFor(code))throw Error('ticket')
  return unseal(bytes.slice(260),code)
}
