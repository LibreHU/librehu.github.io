// Run from the extracted Toolbox ZIP.
import {desktop} from './tools/toolbox/desktop.mjs'
import {readFile} from 'node:fs/promises'
import {spawn} from 'node:child_process'
const {url}=await desktop(await readFile(new URL('index.html',import.meta.url),'utf8'))
console.log("LibreHU · GitHub\n"+url+"\nCtrl+C pour quitter / Ctrl+C to exit")
const [cmd,...args]=process.platform==='win32'?['rundll32.exe','url.dll,FileProtocolHandler',url]:
  [process.platform==='darwin'?'open':'xdg-open',url]
spawn(cmd,args,{stdio:'ignore'}).on('error',()=>{})
