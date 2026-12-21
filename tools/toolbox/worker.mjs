// Cloudflare Workers Free. The only upstreams are Turnstile and the private repository.
import {usableFolder} from './src/report.mjs'
import {publish,repositoryAccess} from './src/github.mjs'
import {isEnvelope} from './src/envelope.mjs'
const site='https://librehu.github.io'
const verify='https://challenges.cloudflare.com/turnstile/v0/siteverify'
const maxSize=12*1024*1024
async function readBody(request,size){
  if(!request.body)return null
  const stream=request.body.getReader()
  const parts=[]
  let total=0
  while(true){
    const {value,done}=await stream.read()
    if(done)break
    total+=value.length
    if(total>maxSize||(size!==null&&total>size)){await stream.cancel();return null}
    parts.push(value)
  }
  if(size!==null&&total!==size)return null
  const bytes=new Uint8Array(total)
  let offset=0
  for(const part of parts){bytes.set(part,offset);offset+=part.length}
  return bytes
}
// workerd requires manual redirects. Never forward a credential to Location.
async function edgeFetch(url,{method,headers,body,signal}){
  const res=await fetch(url,{method,headers,body,signal,redirect:'manual'})
  if(res.status>=300&&res.status<400)throw Error('redirect')
  return res
}
// Cache only a boolean per isolate. Every write still checks GitHub independently.
let lastCheck=0,available=false
async function ready(env,network){
  if(!env.GITHUB_TOKEN||!env.TURNSTILE_SECRET||!env.TURNSTILE_SITE_KEY)return false
  if(network===edgeFetch&&Date.now()-lastCheck<120000)return available
  let ok=false
  try{await repositoryAccess(env.GITHUB_TOKEN,network);ok=true}catch{}
  if(network===edgeFetch){lastCheck=Date.now();available=ok}
  return ok
}
export async function receive(request,env,network=edgeFetch){
  const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
    'Referrer-Policy':'no-referrer','Access-Control-Allow-Origin':site,'Vary':'Origin'}
  const reply=(status,ticket)=>new Response(ticket?JSON.stringify({ticket}):null,{status,headers})
  const url=new URL(request.url)
  if(url.pathname==='/check'&&request.method==='GET'){
    // Keep third-party scripts out of the Toolbox document and away from logs.
    if(!/^[a-zA-Z0-9_-]{10,100}$/.test(env.TURNSTILE_SITE_KEY))return reply(503)
    const csp="default-src 'none'; script-src 'unsafe-inline' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; style-src 'unsafe-inline'; frame-ancestors "+site+"; base-uri 'none'; form-action 'none'"
    return new Response(`<!doctype html><meta charset="utf-8"><style>body{margin:0}</style>
<script>
const notify=value=>parent.postMessage({type:'librehu-check',value},'${site}')
function ready(){turnstile.render('#check',{sitekey:'${env.TURNSTILE_SITE_KEY}',action:'diagnostics',size:'flexible',callback:notify,'expired-callback':()=>notify(''),'error-callback':()=>notify('')})}
</script><div id="check"></div><script src="https://challenges.cloudflare.com/turnstile/v0/api.js?onload=ready&render=explicit"></script>`,
      {headers:{...headers,'Content-Type':'text/html;charset=utf-8','Content-Security-Policy':csp}})
  }
  if(url.pathname==='/ready'&&request.method==='GET'&&!url.search){
    if(request.headers.get('Origin')!==site)return reply(403)
    return reply(await ready(env,network)?204:503)
  }
  if(url.pathname!=='/api/reports'||url.search)return reply(404)
  const get=k=>request.headers.get(k)||''
  if(get('Origin')!==site)return reply(403)
  if(request.method==='OPTIONS'){
    headers['Access-Control-Allow-Methods']='POST'
    headers['Access-Control-Allow-Headers']='Content-Type, X-LibreHU-Folder, X-LibreHU-Ticket, X-LibreHU-Challenge'
    return reply(204)
  }
  if(request.method!=='POST')return reply(405)
  if(!env.GITHUB_TOKEN||!env.TURNSTILE_SECRET)return reply(503)
  const ticket=get('X-LibreHU-Ticket'),folder=get('X-LibreHU-Folder'),challenge=get('X-LibreHU-Challenge')
  if(!/^[a-f0-9]{16}$/.test(ticket)||!usableFolder(folder)||!challenge||challenge.length>2048)return reply(400)
  const size=request.headers.has('Content-Length')?Number(get('Content-Length')):null
  if(size!==null&&(!Number.isSafeInteger(size)||size<=292||size>maxSize))return reply(413)
  if(get('Content-Type')!=='application/octet-stream')return reply(415)
  try{
    const response=await network(verify,{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
      headers:{'Content-Type':'application/json'},body:JSON.stringify({secret:env.TURNSTILE_SECRET,response:challenge})})
    if(!response.ok)return reply(503)
    const result=await response.json()
    if(result.success!==true||result.hostname!==url.hostname||result.action!=='diagnostics')return reply(403)
    const bytes=await readBody(request,size)
    if(!bytes)return reply(413)
    if(!isEnvelope(bytes)||new TextDecoder().decode(bytes.subarray(260,264))!=='LHU1')return reply(400)
    const path='reports/'+folder+'/'+new Date().toISOString().slice(0,10)+'_'+ticket+'.lhu'
    await publish({path,bytes},env.GITHUB_TOKEN,network)
    return reply(201,ticket)
  }catch{return reply(502)}
}
export default {fetch:(req,env)=>receive(req,env)}
