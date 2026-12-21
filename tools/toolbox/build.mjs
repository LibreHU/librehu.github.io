import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import {build} from 'esbuild'
const read=f=>fs.readFileSync(f,'utf8')
const result=await build({entryPoints:['src/app.mjs'],bundle:true,minify:true,write:false,platform:'browser',target:'es2022',legalComments:'none'})
const licenses=['lucide','fflate',...fs.readdirSync('node_modules/@yume-chan').map(n=>'@yume-chan/'+n)].map(n=>n+'\n'+read('node_modules/'+n+'/LICENSE'))
licenses.unshift('LibreHU Toolbox · AGPL-3.0-or-later\nLK engine: assets/lkpatch.js of the site (the same files as lkpatch.py).\n'+read('../../LICENSE'),read('../../LICENSES/OFL-1.1-RobotoFlex.txt'))
licenses.push(read('../../LICENSE-ADDITIONAL-TERMS.md'))
const inline=(file,type)=>'data:'+type+';base64,'+fs.readFileSync('../../assets/'+file).toString('base64')
const theme=read('../../assets/shapes.css')+'\n'+read('../../assets/style.css')
  .replace('fonts/roboto-flex-latin-ext.woff2',inline('fonts/roboto-flex-latin-ext.woff2','font/woff2'))
  .replace('fonts/roboto-flex-latin.woff2',inline('fonts/roboto-flex-latin.woff2','font/woff2'))
const page=execFileSync('python3',['-B','shell.py'],{encoding:'utf8'}).replace('STYLE_HERE',()=>theme+'\n'+read('src/style.css'))
.replaceAll('FAVICON_HERE',inline('favicon.svg','image/svg+xml'))
.replace('LANG_HERE',()=>read('../../assets/lang.js'))
.replace('LICENSE_HERE',()=>licenses.join('\n\n').replaceAll('\r\n','\n').replace(/[ \t]+$/gm,'').replaceAll('&','&amp;').replaceAll('<','&lt;'))
.replace('SCRIPT_HERE',()=>result.outputFiles[0].text.replaceAll('</script','<\\/script'))
fs.mkdirSync('dist',{recursive:true})
fs.writeFileSync('dist/index.html',page.trimEnd()+'\n')
