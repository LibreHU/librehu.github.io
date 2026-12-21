import {publish} from './src/github.mjs'
import {validFolder,reportPath} from './src/report.mjs'
// Run behind TLS. Owner features require a preview protected by an upstream login.
import {createServer} from 'node:http'
import {createHash} from 'node:crypto'
import {readFile,writeFile,rename} from 'node:fs/promises'
import {existsSync,realpathSync} from 'node:fs'
import {isAbsolute,join,resolve,sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import {newCode,proof} from './src/private.mjs'
const repo='LibreHU/LibreHU-diagnostics'
const base='https://api.github.com/repos/'+repo
const max=12*1024*1024
const root=fileURLToPath(new URL('.',import.meta.url))
// The Pages repository is public. Do not write invitation records into it, even via symlinks.
const source=resolve(root,existsSync(join(root,'../build.py'))?'../..':'.')
const dir=process.env.LIBREHU_INVITES
function privateDirectory(path){
  if(!path||!isAbsolute(path))throw Error('Set LIBREHU_INVITES to an existing absolute path outside the site')
  const target=realpathSync(path)
  if(target===source||target.startsWith(source+sep))throw Error('Keep invitations outside the site')
  return target
}
const idFor=token=>createHash('sha256').update(token).digest('hex')
export async function invite(directory=dir){
  const code=newCode()
  return {code,...await register(await proof(code),privateDirectory(directory))}
}
async function register(auth,directory){
  const id=idFor(auth)
  const expires=Date.now()+48*3600000
  await writeFile(join(directory,id),String(expires),{flag:'wx',mode:0o600})
  return {ticket:id.slice(0,16),expires:new Date(expires).toISOString()}
}
async function privateRepository(token,request,writing){
  const headers={Authorization:'Bearer '+token,Accept:'application/vnd.github+json','Content-Type':'application/json','User-Agent':'LibreHU-diagnostics-relay'}
  const github=(url,options={})=>request(url,{...options,headers:{...headers,...options.headers},redirect:'error',signal:AbortSignal.timeout(30000)})
  const check=await github(base)
  if(!check.ok)throw Error('unavailable')
  const info=await check.json()
  if(info.full_name!==repo||info.private!==true||info.visibility!=='private'||!(writing?info.permissions?.push:info.permissions?.pull)||info.archived||info.disabled)throw Error('closed')
  return github
}
// Only the authenticated owner's preview has this route. Never accept a repository,
// branch, URL or file path supplied by a browser.
async function inbox(token,auth,request){
  const github=await privateRepository(token,request,false)
  const result=await github(base+'/git/trees/main?recursive=1')
  if(!result.ok)throw Error('unavailable')
  const index=await result.json()
  if(index.truncated||!Array.isArray(index.tree))throw Error('incomplete')
  const reports=index.tree.filter(item=>item.type==='blob'&&item.mode==='100644'&&
    item.size>32&&item.size<=max&&reportPath(item.path))
  if(!auth)return reports.map(item=>item.path)
  const ticket=idFor(auth).slice(0,16)
  const matches=reports.filter(item=>reportPath(item.path).ticket===ticket)
  if(matches.length!==1)return null
  const item=matches[0]
  const data=await github(base+'/contents/'+item.path,{headers:{Accept:'application/vnd.github.raw+json'}})
  if(!data.ok)throw Error('unavailable')
  const bytes=Buffer.from(await data.arrayBuffer())
  if(bytes.length!==item.size||bytes.toString('ascii',0,4)!=='LHU1')throw Error('invalid')
  return bytes
}
export function server({origin,token,directory=dir,request=fetch,ownerPreview=false,apiOnly=false,listener}){
  if(!origin||new URL(origin).origin!==origin||!/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))throw Error('Set LIBREHU_ORIGIN to an HTTPS origin or localhost without trailing slash')
  if(apiOnly&&(ownerPreview||!token))throw Error('Upload API requires a dedicated token and forbids owner mode')
  if(token)directory=privateDirectory(directory)
  let pending=0
  const http=listener??createServer({requestTimeout:60000,headersTimeout:12000})
  return http.on('request',async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('X-Frame-Options','DENY')
    function reply(status,obj={}){
      res.writeHead(status,{'Content-Type':'application/json','Connection':'close'})
      res.end(JSON.stringify(obj))
    }
    try{
      if(apiOnly){
        // Public relay exposes one endpoint. Invitations are created on the host.
        if(req.url!=='/api/reports'||!['OPTIONS','POST'].includes(req.method))return reply(404)
        res.setHeader('Vary','Origin')
        if(req.headers.origin!==origin)return reply(403)
        res.setHeader('Access-Control-Allow-Origin',origin)
        if(req.method==='OPTIONS'){
          if(req.headers['access-control-request-method']!=='POST')return reply(403)
          res.writeHead(204,{
            'Access-Control-Allow-Methods':'POST',
            'Access-Control-Allow-Headers':'Content-Type, X-LibreHU-Invite, X-LibreHU-Folder',
            'Access-Control-Max-Age':'600'
          })
          return res.end()
        }
      }
      if(['GET','HEAD'].includes(req.method)&&['/','/index.html','/LibreHU-Toolbox.zip'].includes(req.url)){
        const zip=req.url.endsWith('.zip')
        let file=await readFile(join(root,'dist',zip?'LibreHU-Toolbox.zip':'index.html'))
        // The offline download keeps its original no-network CSP.
        if(req.url==='/'&&token)file=file.toString().replace("connect-src 'none'","connect-src 'self'").replace('<head>','<head><meta name="librehu-relay" content="enabled">')
        if(req.url==='/'&&token&&ownerPreview)file=file.replace('<head>','<head><meta name="owner-preview" content="enabled">')
        res.writeHead(200,{'Content-Type':zip?'application/zip':'text/html; charset=utf-8'})
        return res.end(file)
      }
      if(ownerPreview&&token&&req.method==='POST'&&req.url==='/api/inbox'){
        const auth=req.headers['x-librehu-invite']
        if(req.headers.origin!==origin||!auth||(auth!=='list'&&!/^[a-f0-9]{64}$/.test(auth)))return reply(403)
        if(pending>=3)return reply(429)
        pending++
        try{
          const data=await inbox(token,auth==='list'?null:auth,request)
          if(!data)return reply(404)
          if(Array.isArray(data))return reply(200,{paths:data})
          res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':data.length})
          return res.end(data)
        }catch{return reply(502)}finally{pending--}
      }
      if(ownerPreview&&token&&req.method==='POST'&&req.url==='/api/invitations'){
        const hash=req.headers['x-librehu-invite']
        if(req.headers.origin!==origin||!hash||!/^[a-f0-9]{64}$/.test(hash))return reply(403)
        return reply(201,await register(hash,directory))
      }
      if(req.method!=='POST'||req.url!=='/api/reports')return reply(404)
      if(!token)return reply(503)
      const auth=req.headers['x-librehu-invite']
      if(req.headers.origin!==origin||req.headers['content-type']!=='application/octet-stream'||!auth||!/^[a-f0-9]{64}$/.test(auth))return reply(403)
      const folder=req.headers['x-librehu-folder']
      if(!validFolder(folder))return reply(400)
      const len=Number(req.headers['content-length'])
      if(!Number.isSafeInteger(len)||len<64||len>max)return reply(413)
      if(pending>=3)return reply(429)
      pending++
      try{
        const id=idFor(auth),path=join(directory,id),ticket=id.slice(0,16)
        const record=await readFile(path,'utf8').catch(()=>'')
        const [expiry,receipt]=record.split(' ')
        const expires=Number(expiry)
        if(!(expires>Date.now()))return reply(403)
        const blocks=[]
        for await(const chunk of req)blocks.push(chunk)
        const data=Buffer.concat(blocks)
        if(data.length!==len||!data.subarray(0,4).equals(Buffer.from('LHU1')))return reply(400)
        // A lost browser response can be recovered only with the same ciphertext
        // and destination. A receipt can never authorize another GitHub write.
        const digest=createHash('sha256').update(folder).update(data).digest('hex')
        if(receipt)return receipt===digest?reply(200,{ticket}):reply(403)
        // Atomically claim this invitation before talking to GitHub.
        const claim=path+'.pending'
        try{await rename(path,claim)}catch{return reply(403)}
        // A slower concurrent request may have read the invitation before
        // another finished. Never treat its newly written receipt as a grant.
        if(await readFile(claim,'utf8')!==record||expires<=Date.now()){
          await rename(claim,path)
          return reply(403)
        }
        const destination='reports/'+folder+'/'+new Date().toISOString().slice(0,10)+'_'+ticket+'.lhu'
        try{await publish({path:destination,bytes:data},token,request)}
        catch{await rename(claim,path);return reply(502)}
        await writeFile(claim,expires+' '+digest,{mode:0o600})
        await rename(claim,path)
        return reply(201,{ticket})
      }finally{pending--}
    }catch{reply(500)}
  })
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  if(process.argv[2]==='invite'){
    const {code,ticket,expires}=await invite()
    const {LIBREHU_TOOLBOX_URL:page}=process.env
    if(page){
      const url=new URL(page)
      if(url.protocol!=='https:'||url.origin!==process.env.LIBREHU_ORIGIN||url.username||url.password||url.search||url.hash)
        throw Error('Expected the HTTPS Toolbox URL on LIBREHU_ORIGIN')
      url.hash='logs/'+code
      console.log(JSON.stringify({ticket,expires,link:url.href}))
    }else console.log(JSON.stringify({code,ticket,expires}))
  }
  else {
    const apiOnly=process.argv[2]==='api'
    if(process.argv[2]&&!apiOnly)throw Error('Expected api, invite or no argument')
    server({origin:process.env.LIBREHU_ORIGIN,token:process.env.LIBREHU_GITHUB_TOKEN,apiOnly})
      .listen(Number(process.env.PORT||3000),process.env.HOST||'127.0.0.1')
  }
}
