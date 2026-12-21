import {isEnvelope} from './envelope.mjs'
import {reportPath} from './report.mjs'

const repo='LibreHU/LibreHU-diagnostics'
const api='https://api.github.com/repos/'+repo
const identity={name:'Dok-T',email:'librehu@proton.me'}
const fail=reason=>{throw Error(reason)}
const check=status=>{
  if(status===401)fail('auth')
  if(status===429)fail('limit')
  if(status===403||status===404)fail('access')
}
function base64(bytes){
  if(bytes.toBase64)return bytes.toBase64()
  const blocks=[]
  for(let i=0;i<bytes.length;i+=24576)
    blocks.push(btoa(String.fromCharCode(...bytes.subarray(i,i+24576))))
  return blocks.join('')
}

export async function repositoryAccess(token,request=fetch){
  if(!token||/\s/.test(token))fail('auth')
  const call=(suffix,body,raw=false)=>request(api+suffix,{
    method:body?'PUT':'GET',body,redirect:'error',referrerPolicy:'no-referrer',credentials:'omit',
    signal:AbortSignal.timeout(60000),cache:'no-store',
    headers:{'User-Agent':'LibreHU-Toolbox',Authorization:'Bearer '+token,Accept:raw?'application/vnd.github.raw+json':'application/vnd.github+json',
      ...(body?{'Content-Type':'application/json'}:{})}
  })
  const info=await call('')
  check(info.status)
  if(!info.ok)fail('network')
  const metadata=await info.json()
  if(metadata.id!==1503825869||metadata.full_name!==repo||metadata.default_branch!=='main'||
      metadata.private!==true||metadata.visibility!=='private'||metadata.archived||metadata.disabled||
      metadata.permissions?.push!==true)fail('access')
  return call
}

// Create only. A timeout after a successful write must never lead to a replacement.
export async function publish({path,bytes},token,request=fetch){
  const report=reportPath(path)
  if(!report||!(bytes instanceof Uint8Array)||bytes.length<=32||bytes.length>12*1024*1024||
      (!isEnvelope(bytes)&&new TextDecoder().decode(bytes.subarray(0,4))!=='LHU1'))fail('invalid')
  const call=await repositoryAccess(token,request)
  const suffix='/contents/'+path
  const body=JSON.stringify({branch:'main',message:'diagnostics: receive encrypted report '+report.ticket,
    committer:identity,author:identity,content:base64(bytes)})
  const result=await call(suffix,body).catch(()=>null)
  check(result?.status)
  if(result?.status===201){
    const data=await result.json().catch(()=>null)
    if(data?.content?.path===path&&data.content.size===bytes.length&&/^[a-f0-9]{40}$/.test(data.commit?.sha))
      return {path,ticket:report.ticket,commit:data.commit.sha}
  }
  // Ambiguous response or retry. Compare the encrypted bytes, never just a filename.
  const stored=await call(suffix+'?ref=main',undefined,true)
  if(!stored.ok)fail('network')
  const content=new Uint8Array(await stored.arrayBuffer())
  if(bytes.length!==content.length||!bytes.every((v,i)=>v===content[i]))fail('conflict')
  return {path,ticket:report.ticket}
}
