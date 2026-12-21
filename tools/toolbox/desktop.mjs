// Local session for maintainers. No accounts, credentials or uploads on GitHub Pages.
import {createServer} from 'node:http'
import {randomBytes} from 'node:crypto'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {publish} from './src/github.mjs'

const run=promisify(execFile)
async function credential(){
  const {stdout}=await run('gh',['auth','token','--hostname','github.com'],{timeout:10000,windowsHide:true})
  return stdout.trim()
}
export async function desktop(html,getToken=credential,request=fetch){
  const key=randomBytes(32).toString('hex')
  const home='/'+key+'/'
  const page=html.replace('href="./LibreHU-Toolbox.zip"','href="https://librehu.github.io/toolbox/LibreHU-Toolbox.zip"').replace("connect-src 'none'","connect-src 'self'")
    .replace('<head>','<head><meta name="librehu-desktop" content="github">')
  let origin,busy=false
  const http=createServer({requestTimeout:30000,headersTimeout:10000},async(req,res)=>{
    res.setHeader('X-Frame-Options','DENY')
    res.setHeader('Content-Security-Policy',"frame-ancestors 'none'")
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Cross-Origin-Resource-Policy','same-origin')
    res.setHeader('Cache-Control','no-store')
    function reply(status,result={}){
      res.writeHead(status,{'Content-Type':'application/json','Connection':'close'})
      res.end(JSON.stringify(result))
    }
    if('http://'+req.headers.host!==origin)return reply(403)
    if(req.method==='GET'&&[home,home+'index.html'].includes(req.url)){
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'})
      return res.end(req.url===home?page:html)
    }
    if(req.url!==home+'send')return reply(404)
    if(req.method!=='POST'||req.headers.origin!==origin||
        req.headers['content-type']!=='application/octet-stream')return reply(403)
    const size=Number(req.headers['content-length'])
    if(!Number.isInteger(size)||size<=32||size>12*1024*1024)return reply(413)
    if(busy)return reply(409)
    busy=true
    try{
      const chunks=[]
      for await(const chunk of req)chunks.push(chunk)
      const bytes=Buffer.concat(chunks)
      if(size!==bytes.length)return reply(400)
      let token
      try{token=await getToken()}catch{return reply(401,{error:'auth'})}
      const path=req.headers['x-librehu-path']
      reply(200,await publish({path,bytes},token,request))
    }catch(error){
      const reason=['auth','access','invalid','limit','conflict'].includes(error.message)?error.message:'network'
      reply(502,{error:reason})
    }finally{busy=false}
  })
  await new Promise((ok,fail)=>http.once('error',fail).listen(0,'127.0.0.1',ok))
  origin='http://127.0.0.1:'+http.address().port
  return {http,url:origin+home+'#logs'}
}
