import {isEnvelope,wrapReport,unwrapReport,makeReader} from './envelope.mjs'
import {zipSync} from 'fflate'
import {setupChallenge} from './captcha.mjs'
import {usableFolder,reportDestination,filingPath,reportPath,families,infer,folder,validFolder,ticketText} from './report.mjs'
import {Volume2,Usb,Cpu,X,Download,FileUp,Copy,ShieldCheck,Check,ArrowRight,ChevronDown,Info,RotateCcw,TriangleAlert,FileCode2,Plug,FolderOpen,LockKeyhole,FileDown} from 'lucide'
import {devices,number,plan,scatter,report,reportCmd,hex,xml,csv,verifyFiles} from './core.mjs'
import {identify,patch,supportedBuilds,defaultName,outputName} from './boot.mjs'
import {ticketFor,receiptCode,proof,newCode,seal,unseal} from './private.mjs'
import {repositoryZip,profiles,pcScript,redact,planLogs,desktop,prepareRoot,live,archive,readZip,limit} from './logs.mjs'
import {inspect,collect,usbFailure} from './usb.mjs'
const $=s=>document.querySelector(s)
const icon=(i,n=19)=>'<svg aria-hidden="true" width="'+n+'" height="'+n+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">'+i[2].map(([tag,attr])=>'<'+tag+' '+Object.entries(attr).map(([k,v])=>k+'="'+v+'"').join(' ')+' />').join('')+'</svg>'
const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
let fr=document.documentElement.lang==='fr', tab='read',busy=false,device=null,lk=null,patched=null,lkError='',lkDetail=null,adbError='',phase='',current=null,toastTimer,loadGen=0
let state={}
const t=(f,e)=>fr?f:e
function preset(id){
  const d=devices[id]
  state={id,source:id==='other'?'manual':'example',unit:'B',diskunit:'LBA',
    start:d.start?hex(d.start):'',disk:d.total?String(d.total/512n):'',length:d.total?hex(d.total-d.start-d.tail):'',notice:''}
}
preset('jc')
function message(code){
  if(typeof code==='object')return usbExplanation(code)
  return ({
    number:t('Entrez un entier positif en décimal ou en hexadécimal (0x…).','Enter a positive integer in decimal or hexadecimal (0x…).'),
    aligned:t('Les valeurs doivent être positives et alignées sur 512 octets.','Use positive values aligned to 512 bytes.'),
    bounds:t('La partition userdata dépasse la capacité du disque.','The userdata partition extends beyond the disk.'),
    order:t('Le début de userdata doit être compris entre 1 Mio et la fin du disque.','The userdata offset must be between 1 MiB and the end of the disk.'),
    profile:t('Adresse différente de ce profil. Utilisez le mode eMMC générique.','The offset differs from this profile. Use generic eMMC mode.'),
    scatter:t('Scatter eMMC attendu avec une seule partition userdata dans EMMC_USER.','Expected an eMMC scatter with a single userdata partition in EMMC_USER.'),
    adb:t('Relevé incomplet. Vérifiez les permissions de lecture de mmcblk0 et la présence de userdata.','Incomplete report. Check mmcblk0 access and the userdata partition.'),
    timeout:t('Délai dépassé. Vérifiez la demande d’autorisation sur l’écran Android.','Timed out. Check the authorization prompt on Android.'),
    cancel:t('Sélection annulée.','Selection canceled.'),
    size:t('Sélectionnez une partition LK complète de 384 Kio ou une sauvegarde EMMC_USER depuis 0x0.','Select a full 384 KiB LK partition or an EMMC_USER backup from 0x0.'),
    gpt:t('Table GPT introuvable au début de la sauvegarde.','No GPT found at the start of this backup.'),
    output:t('Contrôle de sortie en échec. Aucun fichier patché produit.','Output check failed. No patched file was produced.'),
    unknown:t('Empreinte inconnue ou LK déjà modifié. Patch bloqué.','Unknown fingerprint or previously modified LK. Patching blocked.'),
    same:t('Le fichier produit aurait le nom de votre fichier d’origine : choisissez un autre nom (-o).','The output would have the name of your input file: choose another name (-o).'),
    stock:t('Le fichier produit remplacerait la copie d’origine lk-stock.bin (le retour en arrière) : choisissez un autre nom (-o).','The output would overwrite the stock copy lk-stock.bin (the way back): choose another name (-o).'),
    format:t('Format invalide ou non pris en charge.','Invalid or unsupported format.')
  })[code]||t('Lecture impossible. Vérifiez le format des données.','Cannot read the data. Check the format.')
}
function toast(text){
  clearTimeout(toastTimer);$('#toast').textContent=text;$('#toast').hidden=false
  toastTimer=setTimeout(()=>$('#toast').hidden=true,3000)
}
function save(name,data,type='application/octet-stream'){
  const url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a')
  a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),20000)
}
async function copy(text){
  try{await navigator.clipboard.writeText(text);toast(t('Copié dans le presse-papiers','Copied to clipboard'))}
  catch{prompt(t('Copier la valeur','Copy value'),text)}
}
function amount(x){
  const i=x>=1073741824n?3:x>=1048576n?2:x>=1024n?1:0
  return (Number(x)/1024**i).toLocaleString(fr?'fr-FR':'en-US',{maximumFractionDigits:2})+' '+(fr?['o','Kio','Mio','Gio']:['B','KiB','MiB','GiB'])[i]
}
function button(id,i,label,cls=''){
  const variant=({primary:'',light:'ghost',mini:'tonal'})[cls]??cls
  return '<button type="button" class="btn '+variant+'" id="'+id+'">'+icon(i)+'<span>'+label+'</span></button>'
}
function tiny(id,i,label){
  return '<button type="button" id="'+id+'" class="icon-btn tiny" title="'+label+'" aria-label="'+label+'">'+icon(i)+'</button>'
}
function fileButton(id,text,accept,cls=''){
  return button(id,FileUp,text,cls)+'<input type="file" id="'+id+'File" hidden accept="'+accept+'">'
}
function select(id,label,opts,value){
  return '<div class="field select"><select aria-label="'+label+'" id="'+id+'">'+opts.map(([k,v])=>'<option value="'+k+'" '+(k===value?'selected':'')+'>'+v+'</option>').join('')+'</select>'+icon(ChevronDown,16)+'</div>'
}
function title(heading,subtitle,actions=''){
  const tools=[['read','Readback'],['adb',t('Diagnostic ADB','ADB diagnostics')],['logs','Logs'],['lk',t('Patch LK','LK patch')]]
  const links=tools.map(([key,label])=>'<button type="button" class="chip" data-tab="'+key+'" aria-pressed="'+(key===tab)+'">'+(key===tab?icon(Check,17):'')+label+'</button>').join('')
  const offline=location.protocol==='file:'?'':'<span class="opts"><a class="chip" href="'+(worker?'./offline.html':'./index.html')+'" download="LibreHU-Toolbox.html">'+icon(Download,17)+t('Version hors ligne','Offline version')+'</a></span>'
  return '<div class="hero"><h1>'+heading+'</h1><p class="lead">'+subtitle+'</p>'+
    (actions?'<div class="actions">'+actions.replaceAll('class="btn ','class="btn lg ')+'</div>':'')+
    '<nav class="chips toolnav" aria-label="'+t('Outils LibreHU','LibreHU tools')+'">'+links+offline+'</nav></div>'
}
function panel(text){return '<h2>'+text+'</h2>'}
function note(text,warn=false){return '<div class="note '+(warn?'warn warning':'info')+'">'+icon(warn?TriangleAlert:Info,20)+'<span>'+text+'</span></div>'}
$('main').addEventListener('click',e=>{
  const entry=e.target.closest('[data-tab]')
  if(entry)go(entry.dataset.tab)
})
$('.skip').onclick=e=>{e.preventDefault();$('main').focus()}
if(location.protocol==='file:')$('#license a').hidden=true
$('#credits').onclick=()=>$('#license').showModal()
document.addEventListener('librehu:lang',()=>{fr=document.documentElement.lang==='fr';if(location.hash==='#reader')readerSetup();else render()})
function render(){
  if(tab==='read')readView()
  if(tab==='adb')adbView()
  if(tab==='lk')lkView()
  if(tab==='logs')logsView()
}
function go(next){tab=next;
  if(location.protocol!=='file:'&&location.hash!=='#'+next)history.replaceState(null,'','#'+next)
  render();$('h1').tabIndex=-1;$('h1').focus({preventScroll:true});window.scrollTo(0,0)}
const units=()=>[['B',t('Octets','Bytes')],['LBA',t('Secteurs','Sectors')]]
function field(key,label,unit){
  return '<label for="'+key+'">'+label+'</label><div class="input"><input id="'+key+'" maxlength="24" autocomplete="off" spellcheck="false" placeholder="'+(key==='length'?t('Facultatif','Optional'):'0x…')+'" value="'+esc(state[key])+'">'+(unit?select(unit,t('Unité — ','Units — ')+label,units(),state[unit]):'<span>'+t('Octets','Bytes')+'</span>')+'</div>'
}
function readView(){
  $('main').innerHTML=title(t('Calculateur Readback','Readback calculator'),t('Préparez vos plages de sauvegarde pour SP Flash Tool, sans userdata.','Plan your SP Flash Tool backup ranges, excluding userdata.'),
    button('via',Usb,t('Lire via ADB','Read with ADB'),'primary')+fileButton('scatter',t('Importer un scatter','Import scatter'),'.txt,.scatter','mini'))+
  '<div class="columns"><section class="card form"><div class="line">'+panel(t('Paramètres','Parameters'))+tiny('reset',RotateCcw,t('Réinitialiser','Reset'))+'</div>'+
  '<label for="profile">'+t('Profil de l’autoradio','Head unit profile')+'</label>'+select('profile',t('Profil de l’autoradio','Head unit profile'),[['jc','JCAC10003  ·  AC8227L'],['uj','UJC201  ·  AC8257'],['other',t('eMMC générique','Generic eMMC')]],state.id)+
  field('disk',t('Capacité eMMC','eMMC capacity'),'diskunit')+field('start',t('Début de userdata','Start of userdata'),'unit')+
  '<details id="advanced" '+(state.source==='scatter'?'open':'')+'><summary>'+t('Taille de userdata et calcul','Userdata size and calculation')+'</summary>'+field('length',t('Taille de userdata','Userdata size'))+
  '<p class="small">'+t('1 secteur = 512 octets. La première plage EMMC_USER finit un octet avant userdata. Sans taille connue, la fin de disque est omise.','1 sector = 512 bytes. The first EMMC_USER range ends one byte before userdata. The disk tail is omitted if size is unknown.')+'</p></details></section>'+
  '<section class="card map" id="map" aria-live="polite"></section></div><section class="card tablecard" id="results"></section>'
  $('#reset').onclick=()=>{preset(state.id);render()}
  $('#profile').onchange=e=>{preset(e.target.value);render()}
  $('#via').onclick=()=>go('adb')
  $('#scatter').onclick=()=>$('#scatterFile').click()
  $('#scatterFile').onchange=async e=>{
    const f=e.target.files[0];if(!f)return
    const form=state
    $('#scatter').disabled=true
    $('#scatter span').textContent=t('Lecture du scatter…','Reading scatter…')
    try{
      if(f.size>1048576)throw Error('scatter')
      const d=scatter(await f.text())
      if(form!==state||tab!=='read'||e.target!==$('#scatterFile'))return
      preset(d.id);Object.assign(state,{disk:'',source:'scatter',name:f.name,start:hex(d.start),length:hex(d.length)})
      render();$('#disk').focus()
    }catch(err){if(form===state && tab==='read' && e.target===$('#scatterFile')){preset('other');state.notice=err.message;render()}}
  }
  for(const k of ['disk','start','length'])$('#'+k).oninput=e=>{
    if(k!=='length' && !(state.source==='scatter' && k==='disk')){state.length='';$('#length').value=''}
    state[k]=e.target.value.trim();state.notice=''
    if(state.source!=='scatter'||k!=='disk')state.source='manual'
    draw()
  }
  for(const [k,unit] of [['disk','diskunit'],['start','unit']])$('#'+unit).onchange=e=>{
    const value=e.target.value
    if(state[k]){
      try{
        const n=number(state[k],state[unit])
        $('#'+k).value=state[k]=value==='B'?hex(n):String(n/512n)
      }catch{state[k]='';$('#'+k).value=''}
    }
    state[unit]=value;draw()
  }
  draw()
}
function source(){
  return ({example:t('Valeurs d’exemple','Sample values'),manual:t('Saisie manuelle','Manual input'),scatter:'Scatter',adb:'ADB'})[state.source]
}
function draw(){
  current=null
  const head='<div class="line">'+panel(t('Plan de sauvegarde','Backup plan'))+'<span class="small">'+source()+'</span></div>'
  try{
    if(state.notice)throw Error(state.notice)
    if(!state.disk||!state.start)throw Error('incomplete')
    current=plan({id:state.id,total:number(state.disk,state.diskunit),start:number(state.start,state.unit),length:state.length?number(state.length):null})
  }catch(e){
    $('#map').innerHTML=head+'<div class="empty"><h3>'+esc(state.source==='scatter'?state.name:t('Plages indisponibles','Ranges unavailable'))+'</h3>'+note(e.message==='incomplete'?t('Renseignez la capacité réelle de mmcblk0 et le début de userdata.','Enter the actual mmcblk0 capacity and userdata start.'):message(e.message),e.message!=='incomplete')+'</div>'
    $('#results').innerHTML=panel(t('Plages de lecture','Readback ranges'))+'<p class="small">'+t('Aucune valeur à exporter.','No values to export.')+'</p>'
    return
  }
  const p=current
  const fraction=(n)=>Number(n)*100/Number(p.total)
  const first=fraction(p.start),last=fraction(p.tail)
  const hint=state.source==='example'?t('Vérifiez ces valeurs sur votre autoradio avant de lancer Readback.','Check these values on your head unit before starting Readback.'):
    state.source==='scatter'?t('Comparez ce scatter à la table réelle de l’unité. Une taille estimée peut être inexacte.','Check this scatter against the device layout. Estimated sizes can differ.'):
    t('Dans SP Flash Tool, recopiez la région, Start Address et Length pour chaque fichier.','In SP Flash Tool, copy the region, Start Address and Length for each file.')
  const segment=(name,from,to)=>'<li><span>'+name+'</span><span class="addresses">'+hex(from)+' – '+hex(to-1n)+'</span><strong>'+amount(to-from)+'</strong></li>'
  $('#map').innerHTML=head+'<div class="volume"><strong>'+amount(p.volume)+'</strong><span>'+t('à sauvegarder dans ','across ')+p.rows.length+' '+(p.rows.length===1?t('fichier','file'):t('fichiers','files'))+'</span></div>'+
  '<div class="rangeLabel"><span>EMMC_USER</span><span>'+amount(p.total)+'</span></div>'+
  '<div class="strip" aria-hidden="true"><i></i><b></b>'+(last?'<i></i>':'')+'</div>'+
  '<ul class="segments">'+segment(t('Avant userdata','Before userdata'),0n,p.start)+
  segment(t('Zone exclue','Excluded'),p.start,p.total-p.tail)+
  (last?segment(t('Fin du disque','Disk tail'),p.total-p.tail,p.total):'')+'</ul>'+
  (p.id==='jc'?'<p class="small overlap">'+t('Le total inclut recovery.img, déjà présent dans emmc_user.bin.','The total includes recovery.img, also contained in emmc_user.bin.')+'</p>':'')+
  '<div class="hint">'+icon(Info,17)+'<span>'+hint+(!last?' '+t('Fin de disque omise. La taille de userdata manque ou ne correspond pas au profil.','Disk tail omitted. Userdata size is missing or does not match the layout.'):'')+'</span></div>'
  $('.strip i').style.width=first+'%'
  if(last)$('.strip i:last-child').style.width=last+'%'
  const labels=[t('Fichier','File'),t('Région','Region'),'Start Address','Length',t('Dernier octet','Last byte')]
  const line=(r)=>'<tr>'+[r.name,r.region,r.offset,r.bytes,r.end].map((x,i)=>'<td data-label="'+labels[i]+'">'+(i===0?'<strong>'+x+'</strong>':i===1?'<span class="region">'+x+'</span>':i<4?'<button class="btn text copy" data-copy="'+hex(x)+'" aria-label="'+t('Copier ','Copy ')+labels[i]+' '+r.name+' '+hex(x)+'">'+hex(x)+icon(Copy,15)+'</button>':'<code>'+hex(x)+'</code>')+'</td>').join('')+'</tr>'
  $('#results').innerHTML='<div class="line">'+panel(t('Plages de lecture','Readback ranges'))+'<div class="actions">'+button('csv',FileDown,'CSV','mini')+(p.id==='other'?'':button('xml',FileCode2,'XML','mini'))+'</div></div>'+
    '<div class="table" tabindex="0" role="region" aria-label="'+t('Plages de lecture','Readback ranges')+'"><table><thead><tr>'+labels.map(x=>'<th scope="col">'+x+'</th>').join('')+'</tr></thead><tbody>'+p.rows.map(line).join('')+'</tbody></table></div>'+
    '<p class="small">'+t('Cliquez sur une adresse ou une longueur pour la copier. Le dernier octet sert au contrôle.','Select a start address or length to copy it. Use the last byte for verification only.')+'</p>'+
    (p.id==='jc'?'<p class="small">'+t('MT8127 · SP Flash Tool v5.2404 ignore parfois le XML. Si la liste est vide, saisissez les lignes à la main.','MT8127 · SP Flash Tool v5.2404 may ignore the XML. If the list is empty, enter the rows manually.')+'</p>':'')+
    (p.id!=='other'?'<details><summary>'+icon(Info,16)+t('À propos de l’export XML','About XML export')+'</summary><p class="small">'+t('Format expérimental SP Flash Tool v5. Vérifiez le profil et chaque région avant utilisation. Le modèle chargé peut être différent de votre unité.','Experimental SP Flash Tool v5 format. Check the profile and every region before use. The loaded layout can differ from your device.')+'</p></details>':'')
  $('#results').insertAdjacentHTML('beforeend','<details><summary>'+icon(ShieldCheck,16)+t('Contrôler les sauvegardes','Check backup files')+'</summary><p class="small">'+t('Compare les noms et tailles aux plages ci-dessus. Ce contrôle ne valide pas le contenu.','Compare file names and sizes with the ranges above. This does not verify the contents.')+'</p>'+
    '<input type="file" id="files" multiple hidden>'+button('checkFiles',FolderOpen,t('Choisir les fichiers','Choose files'),'light')+'<ul id="checks" aria-live="polite"></ul></details>')
  $('#checkFiles').onclick=()=>$('#files').click()
  $('#files').onchange=e=>{
    const labels={ok:t('Taille conforme','Size matches'),mismatch:t('Taille attendue','Expected size'),unlisted:t('Nom inconnu','Unknown file name'),duplicate:t('Doublon','Duplicate name')}
    $('#checks').innerHTML=verifyFiles(p,Array.from(e.target.files)).map(r=>'<li>'+esc(r.name)+' · '+hex(BigInt(r.size))+' — '+labels[r.code]+(r.code==='mismatch'?' '+hex(r.expected):'')+'</li>').join('')
  }
  for(const b of document.querySelectorAll('.copy'))b.onclick=()=>copy(b.dataset.copy)
  const prefix=state.source==='example'?'EXAMPLE-':''
  $('#csv').onclick=()=>save(prefix+'readback.csv',csv(p),'text/csv')
  if($('#xml'))$('#xml').onclick=()=>save(prefix+'readback_ui_bak.xml',xml(p),'application/xml')
}
function usbBlocked(){
  const policy=document.permissionsPolicy||document.featurePolicy
  try{return policy?.allowsFeature('usb')===false&&(!policy.features||policy.features().includes('usb'))}catch{return false}
}
function usbExplanation({step,name,reason}){
  if(reason==='cancel')return t('Aucune unité sélectionnée. Si la liste est vide, vérifiez le débogage USB et le port de données.','No unit selected. If the list is empty, check USB debugging and the data port.')
  if(reason==='stop')return t('Lecture interrompue.','Read stopped.')
  const advice={
    pick:t('Le sélecteur USB ne s’est pas ouvert. Essayez dans Chrome ou Edge sur le PC relié à l’unité.','The USB picker did not open. Try Chrome or Edge on the computer connected to the unit.'),
    permission:t('Le navigateur a refusé la sélection USB. Ouvrez la page dans un onglet Chrome ou Edge sur le PC relié à l’unité et vérifiez les permissions USB du site.','The browser denied USB selection. Open the page in Chrome or Edge on the connected computer and check site USB permissions.'),
    busy:t('Impossible de réserver l’interface ADB. Fermez les autres clients, lancez adb kill-server sur le PC puis réessayez.','Could not claim the ADB interface. Close other clients, run adb kill-server on your PC and retry.'),
    open:t('Unité sélectionnée, mais ouverture USB impossible. Libérez le port ADB du PC et vérifiez le pilote de l’interface Android ADB.','Unit selected, but USB could not open. Release the PC ADB port and check the Android ADB driver.'),
    storage:t('Le navigateur ne peut pas accéder au stockage de la clé ADB. Autorisez les données du site.','The browser cannot access the ADB key store. Allow site data.'),
    auth:t('Le port USB est ouvert. L’autorisation ADB de ce navigateur n’a pas abouti. Vérifiez la demande sur Android. Une autorisation donnée au PC ne couvre pas forcément le navigateur.','USB opened. This browser did not complete ADB authorization. Check the Android prompt. PC authorization may not cover your browser.'),
    root:t('La connexion ADB a réussi, mais la demande adb root a échoué. Réessayez sans relancer adb root.','ADB connected, but adb root failed. Retry without requesting root again.'),
    reconnect:t('La connexion ADB a réussi. Après adb root, la même unité n’a pas pu être reconnectée. Sélectionnez-la à nouveau sans relancer adb root.','ADB connected. After adb root, the same unit could not be reconnected. Select it again without restarting ADB.'),
    reauth:t('Après adb root, la nouvelle connexion ADB a échoué. Vérifiez la demande Android et réessayez sans adb root.','ADB did not reconnect after adb root. Check the Android prompt and retry without adb root.'),
    uid:t('Échec de la vérification des droits avec id -u après adb root. Réessayez sans adb root.','Could not verify permissions using id -u after adb root. Retry without adb root.'),
    report:t('Connexion ADB établie, lecture des partitions interrompue. Essayez le relevé manuel.','ADB connected, but partition reading stopped. Try the manual report.'),
    read:t('ADB connecté. Lecture interrompue pendant ','ADB connected. Read stopped during ')+step+'.'
  }
  return (advice[reason]||advice.open)+' ('+step+' · '+name+')'
}

function usbReady(){
  try{
    return window.isSecureContext&&!usbBlocked()&&
      ['requestDevice','getDevices','dispatchEvent','addEventListener','removeEventListener'].every(k=>typeof navigator.usb?.[k]==='function')
  }catch{return false}
}
function firefoxHelp(){
  if(!/Firefox\//i.test(navigator.userAgent))return ''
  return '<details class="ffhelp"><summary>'+icon(Usb,16)+t('WebUSB sur Firefox · expérimental','Firefox WebUSB · experimental')+'</summary>'+
    '<p class="small">'+t('Firefox ne fournit pas WebUSB. Vous pouvez utiliser les scripts ADB sans extension. Pour essayer l’USB direct, il faut les deux composants suivants.','Firefox has no native WebUSB. ADB scripts work without an extension. To try direct USB, both components below are required.')+'</p>'+
    '<ol><li><a href="https://addons.mozilla.org/firefox/addon/fox-webusb/" rel="noopener noreferrer" target="_blank">fox-webusb · Mozilla Add-ons</a></li>'+
    '<li><a href="https://github.com/steck0714/fox-webusb/blob/main/README.en.md" rel="noopener noreferrer" target="_blank">'+t('Installer et enregistrer fox-webusb-host sur le PC','Install and register fox-webusb-host on the PC')+'</a></li></ol>'+
    '<p class="small">'+t('Cette extension tierce demande un accès étendu aux sites et à un programme local. Préférez un profil Firefox dédié. Rechargez la page après installation. Compatibilité ADB sur autoradio non vérifiée.','The third-party extension requests broad access to sites and a local application. Use a separate Firefox profile. Reload after installation. Head-unit ADB compatibility is unverified.')+'</p>'+
    button('usbCheck',Usb,t('Vérifier WebUSB','Check WebUSB'),'mini')+'<p class="small" role="status" id="usbFeedback"></p></details>'
}
function bindFirefox(){
  const b=$('#usbCheck')
  if(!b)return
  b.onclick=async()=>{
    const result=$('#usbFeedback')
    if(!usbReady()){
      result.textContent=t('API WebUSB absente ou incomplète. Les commandes PC restent disponibles.','WebUSB API missing or incomplete. PC commands are still available.')
      return
    }
    b.disabled=true
    result.textContent=t('Vérification de WebUSB…','Checking WebUSB…')
    let timer
    try{
      await Promise.race([(async()=>{
        if(typeof window.__foxWebUSB?.bridgeInfo==='function'){
          const info=await window.__foxWebUSB.bridgeInfo()
          if(!info||info.success===false||info.available===false||info.error)throw Error('host')
        }
        await navigator.usb.getDevices()
      })(),new Promise((_,reject)=>{timer=setTimeout(reject,6000)})])
      if(!b.isConnected)return
      const text=t('WebUSB répond. Vous pouvez tester la connexion ADB.','WebUSB responds. You can now test ADB connectivity.')
      if((tab==='logs'&&!$('#capture')&&!capture)||(tab==='adb'&&$('#connect').disabled&&!busy)){
        render();$('.ffhelp').open=true;$('#usbFeedback').textContent=text
      }else result.textContent=text
    }catch{result.textContent=t('WebUSB ne répond pas. Vérifiez le programme local et ses permissions.','WebUSB did not respond. Check the native host and permissions.')}
    finally{clearTimeout(timer);b.disabled=false}
  }
}

let pasted=''
function adbView(){
  const ok=usbReady()
  const status=capture?t('Collecte des logs en cours.','Log capture in progress.'):busy?(phase==='pick'?t('Choisissez l’appareil dans la fenêtre USB.','Select the device in the USB dialog.'):t('Autorisez la connexion sur l’écran Android. Lecture en cours…','Authorize the connection on Android. Reading…')):t('La connexion se ferme après le relevé. La clé d’autorisation ADB reste dans ce navigateur.','The connection closes after the scan. The ADB authorization key stays in this browser.')
  $('main').innerHTML=title(t('Diagnostic ADB','ADB diagnostics'),t('Mesurez la capacité eMMC et le début de userdata pour Readback.','Read the eMMC capacity and userdata offset for Readback.'))+
  '<div class="columns"><section class="card">'+panel(t('Connexion USB','USB connection'))+
  '<ol class="steps"><li>'+t('Activez le débogage USB dans les options développeur.','Enable USB debugging in Developer options.')+'</li><li>'+t('Reliez le port USB de données et libérez le port ADB sur le PC.','Connect the USB data port and close other ADB clients on the PC.')+'</li><li>'+t('Sélectionnez l’unité, puis validez la demande Android.','Select the unit and approve the Android prompt.')+'</li></ol>'+
  button('connect',Plug,busy?t('En attente…','Waiting…'):t('Connecter en USB','Connect via USB'),'primary')+
  '<p class="small" role="status">'+status+'</p>'+firefoxHelp()+(adbError?note(message(adbError),true):'')+(!ok?note(t('WebUSB indisponible. Utilisez Chrome ou Edge sur ordinateur, ou le relevé manuel.','WebUSB unavailable. Use desktop Chrome or Edge, or the manual report.'),true):'')+'</section>'+
  '<section class="card manual">'+panel(t('Relevé manuel','Manual report'))+
  '<p class="small">'+t('Sur le PC, lancez <code>adb shell</code>, puis collez la commande dans le terminal.','On your PC, run <code>adb shell</code>, then paste the command into the terminal.')+'</p>'+
  '<div class="actions">'+button('cmd',Copy,t('Copier la commande','Copy command'),'mini')+'</div>'+
  '<details><summary>'+t('Voir la commande','View command')+'</summary><pre tabindex="0">'+esc(reportCmd)+'</pre></details>'+
  '<label for="report">'+t('Résultat du terminal','Terminal output')+'</label><textarea id="report" maxlength="16384" rows="4" placeholder="MODEL=…&#10;SOC=…&#10;ANDROID=…&#10;SECTORS=…">'+esc(pasted)+'</textarea>'+
  '<div class="actions">'+button('parse',Check,t('Analyser le relevé','Parse report'),'light')+button('clear',RotateCcw,t('Effacer','Clear'),'text')+'</div><div id="reportError" role="alert"></div></section></div>'+
  (device?'<section class="card map tablecard" id="deviceReport" tabindex="-1">'+panel(t('Relevé de l’unité','Device report'))+'<dl>'+[[t('Modèle','Model'),device.model],['SoC',device.soc],['Android',device.android],['mmcblk0',String(device.total/512n)+' × 512'],['userdata',hex(device.start)]].map(([k,v])=>'<dt>'+k+'</dt><dd>'+esc(v)+'</dd>').join('')+'</dl>'+button('apply',ArrowRight,t('Calculer le Readback','Calculate Readback'),'primary')+'</section>':'')
  bindFirefox()
  $('#connect').disabled=!ok||busy;$('#parse').disabled=busy;$('#clear').disabled=busy
  $('#report').oninput=e=>{pasted=e.target.value}
  $('#clear').onclick=()=>{device=null;pasted='';adbError='';render()}
  $('#cmd').onclick=()=>copy(reportCmd)
  $('#connect').onclick=async()=>{
    busy=true;device=null;adbError='';phase='pick';render()
    try{device=await inspect(next=>{phase=next;if(tab==='adb')render()})}
    catch(e){adbError=['adb','aligned','order','bounds','number'].includes(e.message)?e.message:usbFailure(e,phase)}
    finally{busy=false;if(tab==='adb'){render();$('#deviceReport')?.focus()}else {if(tab==='logs')render();toast(t('Diagnostic ADB terminé','ADB scan finished'))}}
  }
  $('#parse').onclick=()=>{
    device=null;adbError=''
    try{device=report(pasted);render();$('#deviceReport').focus()}
    catch(e){render();$('#reportError').innerHTML=note(message(e.message),true);$('#report').focus()}
  }
  if($('#apply'))$('#apply').onclick=()=>{
    preset(device.id)
    Object.assign(state,{source:'adb',disk:String(device.total/512n),start:hex(device.start),length:hex(device.length)})
    go('read')
  }
}
let checkingFile=false,patching=false,patchGen=0
// Options of lkpatch.py: --keep-orange, --keep-counter, --logo-wait, --check, -o (file name only: the browser saves
// into its download folder).
const lkOpt={keep:false,counter:false,logo:false,only:false,name:defaultName}
function lkView(){
  const known=lk?.build,uj=lk?.soc==='ac8257'
  // An option that changes nothing in the loaded LK is greyed, with the reason.
  const tick=(id,on,label,arg,letter)=>{
    const off=known&&letter&&!lk.opts.includes(letter)
    return '<label class="tick"><input id="'+id+'" type="checkbox" '+(on&&!off?'checked':'')+(off?' disabled':'')+'><span>'+label+' <code>'+arg+'</code>'+(off?' <span class="small">('+t('sans effet sur ce LK','no effect on this LK')+')</span>':'')+'</span></label>'
  }
  const edits=patched?'<ul class="lk-edits">'+patched.edits.map(e=>'<li>'+t(esc(e.fr),esc(e.en))+'</li>').join('')+'</ul>':''
  const log=patched?'<details class="lk-log"><summary>'+t('Détails pour une demande d’aide (les lignes de lkpatch.py)','Details for a help request (the lines of lkpatch.py)')+'</summary><pre tabindex="0">'+esc(patched.log)+'</pre></details>':''
  $('main').innerHTML=title(t('Patch du LK','LK patch'),t('Créez un LK modifié à partir de la sauvegarde de votre JCAC10003, JCAC10S08 ou UJC201, avec les options du script lkpatch.py.','Create a modified LK from the backup of your JCAC10003, JCAC10S08 or UJC201, with the options of the lkpatch.py script.'))+
  '<div class="columns"><section class="card">'+panel(t('Image d’origine','Original image'))+
  '<div id="drop" class="drop"><h3>'+t('Déposez un fichier ici','Drop a file here')+'</h3><p>lk.bin · lk.img · emmc_user.bin</p>'+
  fileButton('lk',t('Choisir un fichier','Choose file'),'.bin,.img','primary')+'</div>'+
  '<p class="small">'+t('LK de 384 Kio (AC8227L) ou 2 Mio (AC8257), ou sauvegarde EMMC_USER commençant à 0x0 (la partition LK est trouvée par la table GPT). Seule la tranche utile est lue.','384 KiB (AC8227L) or 2 MiB (AC8257) LK, or EMMC_USER backup starting at 0x0 (the LK partition is found through the GPT). Only the required slices are read.')+'</p>'+
  '</section><section class="card lk-options">'+panel(t('Options (celles de lkpatch.py)','Options (those of lkpatch.py)'))+
  tick('lkKeep',lkOpt.keep,t('Garder l’écran « Orange State » de 5 s','Keep the 5 s “Orange State” screen'),'--keep-orange','o')+
  tick('lkCounter',lkOpt.counter,t('Garder le compteur de démarrages (seulement avec l’Android de Jancar)','Keep the boot counter (only with Jancar’s Android)'),'--keep-counter','c')+
  tick('lkLogo',lkOpt.logo,t('Essai : attendre le logo de démarrage, 2 s au plus, et noter le résultat dans /proc/cmdline','Trial: wait for the boot logo, 2 s at most, and note the result in /proc/cmdline'),'--logo-wait','w')+
  tick('lkOnly',lkOpt.only,t('Vérifier seulement : lister les modifications, ne fabriquer aucun fichier','Check only: list the changes, make no file'),'--check')+
  '<label for="lkName">'+t('Nom du fichier produit','Output file name')+' <code>-o</code></label>'+
  '<input id="lkName" maxlength="96" autocomplete="off" spellcheck="false" placeholder="'+defaultName+'" value="'+esc(lkOpt.name===defaultName?'':lkOpt.name)+'"'+(lkOpt.only?' disabled':'')+'>'+
  '<p class="small">'+t('Vide : '+defaultName+', comme le script.','Empty: '+defaultName+', as the script.')+'</p>'+
  '</section></div><div class="columns"><section class="card map">'+panel(t('Contrôle de compatibilité','Compatibility check'))+
  (lk?'<h3>'+esc(lk.name)+'</h3><p class="small">SHA-256 · '+t('Original','Original')+'</p><code class="hash">'+lk.hash+'</code>':'')+
  (known?'<p class="valid">'+icon(Check)+' '+known[0]+'</p><div class="actions">'+button('original',Download,t('LK d’origine','Stock LK'),'light')+
    (patched&&!patched.check?button('patched',Download,esc(patched.name),'primary'):button('patch',lkOpt.only?ShieldCheck:Cpu,patching?(lkOpt.only?t('Vérification…','Checking…'):t('Création…','Creating…')):(lkOpt.only?t('Vérifier','Check'):t('Créer la copie','Create copy')),'primary'))+'</div>'+
    (patched?(patched.check?'<p class="valid" role="status">'+icon(Check)+' '+t('Vérification OK : chaque modification a été trouvée une fois. Aucun fichier fabriqué (--check).','Check OK: every change was found once. No file made (--check).')+'</p>'
      :'<p class="small">SHA-256 · '+esc(patched.name)+'</p><code class="hash">'+patched.digest+'</code>')+edits+log:''):'')+
  (lkError?note(lkDetail?t(esc(lkDetail.fr),esc(lkDetail.en))+'. '+t('Rien n’a été produit : gardez votre LK d’origine.','Nothing was produced: keep your stock LK.'):message(lkError),true):(!known?(checkingFile?'<p role="status">'+t('Vérification du fichier…','Checking file…')+'</p>':
    '<p>'+t('L’empreinte SHA-256 du LK doit correspondre à une version d’origine.','The LK’s SHA-256 digest must match a stock version.')+'</p>'+
    '<dl class="builds">'+supportedBuilds.map(({name,hash})=>'<dt>'+esc(name)+'</dt><dd><span class="sr">SHA-256 </span>'+hash+'</dd>').join('')+'</dl>'):''))+
  '</section><section class="card tablecard">'+panel(t('Portée du patch','Patch scope'))+
  (uj?'<ul class="lk-scope"><li>'+t('Le compteur de démarrages MetaZone ne fait plus chercher une mise à jour Jancar (jac.upd) sur SD ou USB après 5 démarrages.','The MetaZone boot counter no longer makes the LK look for a Jancar update (jac.upd) on SD or USB after 5 boots.')+'</li>'+
  '<li>'+t('« fastboot flashing unlock » / « lock » marchent sans les touches de volume et sans effacer userdata.','“fastboot flashing unlock” / “lock” work without the volume keys and without erasing userdata.')+'</li>'+
  '<li>'+t('Fastboot et recovery par adb servent déjà une seule fois dans ce LK, et il n’a pas d’écran « Orange State ».','Fastboot and recovery through adb are already one-shot in this LK, and it has no “Orange State” screen.')+'</li></ul>'+
  note(t('AC8257 : pas essayé sur une unité. La partition LK contient aussi un certificat avec l’empreinte du LK d’origine : si le preloader de votre unité vérifie le LK, il refusera ce fichier et l’unité ne démarrera pas. Écrivez seulement LK, laissez lk2 tel quel.','AC8257: not tested on a unit. The LK partition also holds a certificate with the hash of the stock LK: if your unit’s preloader checks the LK, it will refuse this file and the unit will not start. Write LK only, leave lk2 as it is.')+(lk.lk2===false?' '+t('Dans cette sauvegarde, lk2 n’est pas identique à LK.','In this backup, lk2 is not the same as LK.'):''),true):
  '<ul class="lk-scope"><li>'+t('« adb reboot bootloader » ouvre fastboot (une fois).','“adb reboot bootloader” opens fastboot (once).')+'</li>'+
  '<li>'+t('« adb reboot recovery » et la commande « boot-recovery » de MISC ne servent qu’une fois : plus de boucle de recovery.','“adb reboot recovery” and the “boot-recovery” command in MISC are one-shot: no recovery loop.')+'</li>'+
  '<li>'+t('Le compteur de démarrages MetaZone ne force plus le recovery après 5 démarrages, sauf avec --keep-counter.','The MetaZone boot counter no longer forces recovery after 5 boots, unless --keep-counter.')+'</li>'+
  '<li>'+t('« fastboot flashing unlock » / « lock » marchent sans les touches de volume et sans effacer userdata.','“fastboot flashing unlock” / “lock” work without the volume keys and without erasing userdata.')+'</li>'+
  '<li>'+t('L’écran « Orange State » de 5 s est sauté, sauf avec --keep-orange.','The 5 s “Orange State” screen is skipped, unless --keep-orange.')+'</li></ul>')+
  note(t('Le fichier produit est celui de lkpatch.py avec les mêmes options (empreinte contrôlée). Une erreur de bootloader peut empêcher le démarrage : gardez votre sauvegarde complète et le LK d’origine. Cet outil ne flashe rien.','The output is the file lkpatch.py makes with the same options (digest checked). A bootloader error can prevent startup: keep your full backup and the stock LK. This tool performs no flashing.'),true)+'</section></div>'
  async function load(file){
    if(!file)return
    const generation=++loadGen
    checkingFile=true;patching=false;lk=null;patched=null;lkError='';lkDetail=null;render()
    try{
      const data=await identify(file)
      if(generation!==loadGen)return
      lk={...data,name:file.name}
      if(!lk.build)lkError='unknown'
    }catch(e){if(generation===loadGen){lkError=e.message;lkDetail=e.detail||null}}
    if(generation===loadGen)checkingFile=false
    if(tab==='lk')render()
  }
  // An option changed: the result shown no longer matches it.
  const changed=()=>{patched=null;if(lkError!=='unknown'&&!lkDetail)lkError='';patchGen++;patching=false;render()}
  $('#lkKeep').onchange=e=>{lkOpt.keep=e.target.checked;changed()}
  $('#lkCounter').onchange=e=>{lkOpt.counter=e.target.checked;changed()}
  $('#lkLogo').onchange=e=>{lkOpt.logo=e.target.checked;changed()}
  $('#lkOnly').onchange=e=>{lkOpt.only=e.target.checked;changed()}
  $('#lkName').onchange=e=>{lkOpt.name=e.target.value.trim()||defaultName;changed()}
  $('#lk').onclick=()=>$('#lkFile').click()
  $('#lkFile').onchange=e=>load(e.target.files[0])
  $('#drop').ondragover=e=>{e.preventDefault();e.currentTarget.classList.add('over')}
  $('#drop').ondragleave=e=>e.currentTarget.classList.remove('over')
  $('#drop').ondrop=e=>{e.preventDefault();load(e.dataTransfer.files[0])}
  if(known){
    $('#original').onclick=()=>save('lk-stock.bin',lk.bytes)
    if(patched&&!patched.check)$('#patched').onclick=()=>save(patched.name,patched.bytes)
    else if(patching)$('#patch').disabled=true
    else $('#patch').onclick=async()=>{
      lkError='';lkDetail=null
      let name
      try{name=lkOpt.only?defaultName:outputName(lkOpt.name,lk)}catch(e){lkError=e.message;render();return}
      patching=true;render()
      const generation=loadGen,run=++patchGen,live=()=>generation===loadGen&&run===patchGen
      try{const data=await patch(lk,{keep:lkOpt.keep,counter:lkOpt.counter,logo:lkOpt.logo,only:lkOpt.only,name});if(live())patched=data}
      catch(e){if(live()){lkError=e.message==='engine'?'engine':'output';lkDetail=e.detail||null}}
      if(live())patching=false
      if(tab==='lk')render()
    }
  }
}
for(const ev of ['drop','dragover'])window.addEventListener(ev,e=>e.preventDefault())
let profile='basic',mask=true,asRoot=true,capture=null,stage='',logError='',records=[],meta=null,reading=false
let repositoryFile=null
let selected='',query='',errorsOnly=false,searchTimer
const logPlan=()=>planLogs(profile)
function logLabels(){
  return {ok:t('Lu','Read'),error:t('À vérifier','Check'),denied:t('Accès refusé','Denied'),
    empty:t('Vide','Empty'),import:t('Importé','Imported')}
}
function logMessage(){
  if(logError==='limit')return t('Limite de 32 Mio atteinte. Choisissez un profil ciblé.','32 MiB limit reached. Choose a narrower profile.')
  if(logError==='invite')return t('Ce fichier contient une invitation privée. Utilisez « Charger l’invitation » dans le formulaire du rapport.','This file contains a private invitation. Use “Load invitation” in the report form.')
  if(logError==='import')return t('Archive incompatible. Utilisez un ZIP contenant des journaux texte à la racine, ou des fichiers TXT ou LOG (64 Mio au total).','Unsupported archive. Use a ZIP with text logs at its root, or TXT or LOG files (64 MiB total).')
  return message(logError)
}
function logStatus(){
  if(reading)return t('Ouverture…','Opening…')
  if(capture){
    if(stage==='open')return t('Ouverture du port USB…','Opening USB…')
    if(stage==='reauth')return t('Nouvelle autorisation ADB après adb root…','Authorizing ADB again after adb root…')
    if(stage==='uid')return t('Vérification des droits ADB…','Checking ADB permissions…')
    if(stage==='root')return t('Demande adb root…','Requesting adb root…')
    if(stage==='reconnect')return t('Redémarrage ADB, attente de la même unité…','Restarting ADB, waiting for the same unit…')
    if(stage==='pick')return t('Sélectionnez le port USB de l’unité.','Select the unit’s USB port.')
    if(stage==='auth')return t('Autorisez la connexion ADB sur l’unité.','Allow ADB on the head unit.')
    return (records.length+1)+' / '+logPlan().length+' · '+stage
  }
  if(busy)return t('Diagnostic ADB en cours.','ADB diagnostics running.')
  if(meta){
    const warnings=records.filter(x=>x.status!=='ok'||x.clipped).length
    return (meta.complete?t('Collecte terminée','Capture complete'):t('Collecte partielle','Partial capture'))+' · '+(records.length-warnings)+' / '+meta.total+t(' fichiers lus sans alerte',' files read without warnings')
  }
  if(logError)return ''
  return t('La connexion se ferme après la collecte. La clé ADB reste dans ce navigateur.','The ADB key stays in this browser. The connection closes after capture.')
}
function desktopLogs(){
  return '<p class="small">'+t('Pour utiliser ADB sur le PC, suivez ces étapes. Connectez une seule unité et autorisez le débogage USB. Téléchargez puis exécutez le script du profil avec Android Platform Tools installé.','To use ADB on your computer, follow these steps. Connect one device and allow USB debugging. Download and run the profile script with Android Platform Tools installed.')+'</p>'+
    '<div class="actions">'+button('winLogs',Download,'Windows · .cmd','primary')+button('shLogs',Download,'Linux / macOS · .sh','light')+'</div>'+
    '<p class="small">'+t('Sous Linux et macOS, lancez','On Linux and macOS, run')+' <code>sh LibreHU-'+profile+'.sh</code>. '+t('Ouvrez le ZIP obtenu avec « Ouvrir des logs », puis « Masquer pour partager ». Les fichiers du PC restent bruts.','Select the ZIP under “Open logs”, then “Mask for sharing”. Local PC files remain unmasked.')+'</p>'
}

// A tester opens a private link. Never accept a destination from that link.
const worker=document.querySelector('meta[name=librehu-worker]')
let verification=''
window.addEventListener('message',event=>{
  const frame=$('#antiBot')
  if(!worker||!frame||event.source!==frame.contentWindow||event.origin!==worker.content||event.data?.type!=='librehu-check')return
  verification=typeof event.data.value==='string'?event.data.value:''
  if(verification&&!draft?.done&&!draft?.pending&&$('#quickStatus'))$('#quickStatus').textContent=''
})
let testerCode='',draft=null
function testerFields(){
  if(!draft){
    const data=infer(records)
    draft={issue:{...data,nickname:'',description:''},pending:false,status:'',done:false}
  }
  const {issue}=draft
  const auto=usableFolder(folder(issue))
  return '<form id="quickReport">'+
    '<label for="quickNick">'+t('Pseudo','Nickname')+'</label><input id="quickNick" required maxlength="40" autocomplete="off" value="'+esc(issue.nickname)+'">'+
    '<label for="quickBug">'+t('Que s’est-il passé ?','What happened?')+'</label><textarea id="quickBug" required maxlength="4000" rows="2">'+esc(issue.description)+'</textarea>'+
    '<details '+(auto?'':'open')+'><summary>'+esc(auto?issue.model+' · '+issue.firmware:t('Vérifier mon autoradio','Check my device'))+'</summary>'+
    '<label for="quickFamily">'+t('Plateforme','Platform')+'</label>'+select('quickFamily',t('Plateforme','Platform'),families.map(f=>[f,f==='OTHER'?t('Autre','Other'):f]),issue.family)+
    '<label for="quickModel">'+t('Modèle','Device model')+'</label><input id="quickModel" maxlength="48" value="'+esc(issue.model)+'">'+
    '<label for="quickFW">'+t('Version du firmware','Firmware version')+'</label><input id="quickFW" maxlength="96" value="'+esc(issue.firmware)+'"></details>'+
    '<p class="small">'+t('Vérifiez les logs avant de les envoyer. LibreHU recevra votre message et les logs chiffrés. Le modèle et la version serviront au classement.','Check your logs before sending. LibreHU will receive your message and encrypted logs. Model and version are used for filing.')+'</p>'+
    (worker&&!draft.done?'<div id="botFrame"></div><p class="small" id="availability" role="status"></p>':'')+
    '<div class="actions"><button type="submit" class="btn" id="sendNow">'+icon(ArrowRight)+t('Envoyer à LibreHU','Send to LibreHU')+'</button>'+
    (worker&&!draft.done?'<button type="submit" class="btn" id="savePrivate" hidden>'+icon(Download)+t('Enregistrer le rapport chiffré','Save encrypted report')+'</button>'+
      '<button type="button" class="btn ghost" id="checkAgain" hidden>'+icon(RotateCcw)+t('Réessayer','Retry')+'</button>':'')+'</div>'+
    '<p role="status" id="quickStatus"></p></form>'
}
function bindTester(){
  verification=''
  const form=$('#quickReport'),state=draft
  let mode=worker?'checking':'send'
  async function checkReceiver(){
    mode='checking'
    const hint=form.querySelector('#availability')
    state.status=''
    hint.textContent=t('Vérification de la connexion…','Checking connection…')
    show()
    try{
      const response=await fetch(worker.content+'/ready',{credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)})
      if(response.status!==204)throw Error()
      if(!form.isConnected)return
      mode='send'
      hint.textContent=''
      const frame=document.createElement('iframe')
      frame.id='antiBot';frame.referrerPolicy='no-referrer'
      frame.sandbox='allow-scripts allow-same-origin'
      frame.title=t('Vérification anti-robot','Bot check')
      frame.src=worker.content+'/check'
      form.querySelector('#botFrame').replaceChildren(frame)
    }catch{
      mode='save'
      hint.textContent=t('Envoi indisponible. Gardez une copie chiffrée ou réessayez. Aucun rapport envoyé.','Sending unavailable. Save an encrypted copy or retry. No report was sent.')
    }
    show()
  }
  const fields={quickNick:'nickname',quickBug:'description',quickFamily:'family',quickModel:'model',quickFW:'firmware'}
  function show(){
    if(!form.isConnected){if(draft===state&&tab==='logs'&&!state.pending)logsView();return}
    for(const element of form.elements)element.disabled=state.pending||state.done
    for(const id of ['#capture','#openLogs','#eraseLogs','#logProfile','#mask','#root'])if($(id))$(id).disabled=state.pending||reading
    form.querySelector('#quickStatus').textContent=state.status
    form.querySelector('#sendNow').hidden=state.done||mode!=='send'
    if(worker&&form.querySelector('#savePrivate')){
      form.querySelector('#savePrivate').hidden=mode!=='save'||state.done
      form.querySelector('#checkAgain').hidden=mode!=='save'||state.done
    }
  }
  for(const [id,k] of Object.entries(fields))$('#'+id).oninput=e=>{
    state.issue[k]=e.target.value
    state.payload=null
    state.status=''
    const issue=state.issue
    form.querySelector('summary').textContent=usableFolder(folder(issue))?issue.model+' · '+issue.firmware:t('Vérifier mon autoradio','Check my device')
    show()
  }
  form.onsubmit=async e=>{
    e.preventDefault()
    if(state.done||state.pending||(!testerCode&&!worker)||!meta?.masked||state!==draft)return
    const code=testerCode,issue={...state.issue}
    for(const k of Object.keys(issue))issue[k]=issue[k].trim()
    if(!issue.nickname||!issue.description){state.status=t('Précisez votre pseudo et le problème.','Enter your nickname and describe the problem.');show();return}
    const path=folder(issue)
    if(!usableFolder(path)){
      form.querySelector('details').open=true
      state.status=t('Vérifiez le modèle et la version du firmware.','Check the model and firmware version.');show();return
    }
    if(mode==='checking'||(mode==='save'&&e.submitter?.id!=='savePrivate'))return
    if(mode==='send'&&worker&&!verification){
      state.status=t('La vérification anti-robot n’est pas terminée. Vérifiez votre connexion ou votre bloqueur de contenu.','Bot check incomplete. Check your connection or content blocker.');show();return
    }
    state.pending=true
    state.status=mode==='save'?t('Chiffrement…','Encrypting…'):t('Envoi en cours…','Sending…');show()
    try{
      const files=[{file:'signalement.txt',text:ticketText(issue),status:'ok'},...records]
      if(!state.payload){
        const data=archive(files,{...meta,issue})
        if(worker){
          const wrapped=await wrapReport(data,worker.dataset.recipient)
          state.payload=wrapped.bytes;state.ticket=wrapped.ticket
        }else{
          state.payload=await seal(data,code);state.ticket=await ticketFor(code)
        }
      }
      if(state.payload.length>12*1024*1024){
        state.status=t('Rapport trop volumineux. Choisissez un profil plus court.','Report too large. Choose a smaller profile.');return
      }
      if(mode==='save'){
        save('LibreHU-'+state.ticket+'.lhu',state.payload)
        state.status=t('Copie chiffrée enregistrée. Seul LibreHU peut la lire.','Encrypted copy saved. Only LibreHU can open it.')
        return
      }
      const auth=worker?{'X-LibreHU-Ticket':state.ticket,'X-LibreHU-Challenge':verification}:{'X-LibreHU-Invite':await proof(code)}
      const result=await fetch(worker?worker.content+'/api/reports':reportsUrl,{method:'POST',headers:{
        'Content-Type':'application/octet-stream','X-LibreHU-Folder':path,...auth},body:state.payload,
        redirect:'error',referrerPolicy:'no-referrer',credentials:'omit',signal:AbortSignal.timeout(80000)})
      if(result.status===403){state.status=worker?t('Vérification expirée. Réessayez.','Check expired. Try again.'):t('Lien expiré ou déjà utilisé. Demandez un nouveau lien à LibreHU.','Link expired or already used. Ask LibreHU for a new link.');return}
      if(![200,201].includes(result.status))throw Error()
      const {ticket}=await result.json()
      if(ticket!==state.ticket)throw Error()
      state.done=true;state.payload=null
      state.status=t('Rapport reçu. Merci ! Référence ','Report received. Thank you! Reference ')+ticket
    }catch{state.status=mode==='save'?t('Enregistrement impossible.','Could not save report.'):t('Envoi non confirmé. Vos logs sont toujours ici. Réessayez.','Delivery unconfirmed. Your logs are still here. Try again.')}
    finally{
      const frame=form.querySelector('#antiBot')
      if(frame){
        verification=''
        if(state.done)frame.remove()
        else frame.src=worker.content+'/check'
      }
      state.pending=false;show()
    }
  }
  if(worker&&!state.done){
    form.querySelector('#checkAgain').onclick=checkReceiver
    checkReceiver()
  }else show()
}
function logsView(){
  const available=usbReady()
  const plan=logPlan(),ready=records.length&&!capture
  const quick=!!((testerCode||worker)&&ready&&meta?.masked&&crypto.subtle)
  const check=(id,label,on)=>'<label class="tick"><input id="'+id+'" type="checkbox" '+(on?'checked':'')+'>'+label+'</label>'
  const commands=[...(asRoot?prepareRoot:[]),...plan.map(({cmd,file})=>desktop(cmd,file))]
  const row=(cmd,id)=>'<div class="cmdrow"><code>'+esc(cmd)+'</code>'+tiny(id,Copy,t('Copier ','Copy ')+esc(cmd))+'</div>'
  $('main').innerHTML=title(t('Logs LibreHU','LibreHU logs'),t('Collectez les journaux de votre autoradio ou ouvrez un rapport chiffré.','Capture logs from your head unit or open an encrypted report.'),
    fileButton('openLogs',t('Ouvrir des logs','Open logs'),'.zip,.txt,.log,.lhu','primary')+(ownerPreview||desktopGitHub?button('browseInbox',LockKeyhole,t('Rapports reçus','Received reports'),'mini'):''))+
    '<div class="columns"><section class="card logform">'+panel(available?t('Collecte USB','USB capture'):t('Collecte ADB sur PC','Desktop ADB capture'))+
    '<label for="logProfile">'+t('Profil de diagnostic','Diagnostic profile')+'</label>'+
    select('logProfile',t('Profil de diagnostic','Diagnostic profile'),Object.entries(profiles).map(([id,[a,b]])=>[id,t(a,b)]),profile)+
    (available?check('mask',t('Masquer les identifiants courants','Mask common identifiers'),mask):'')+
    check('root',t('Demander adb root avant la collecte','Request adb root before capture'),asRoot)+
    (asRoot?'<p class="small root-hint">'+t('ADB peut redémarrer. Après la collecte, lancez <code>adb unroot</code> sur le PC pour quitter le mode privilégié.','ADB may restart. Run <code>adb unroot</code> on the PC after capture to drop elevated privileges.')+'</p>':'')+
    (usbBlocked()?note(t('La page bloque WebUSB. Ouvrez-la directement dans Chrome ou Edge sur le PC relié à l’unité.','Page permissions block WebUSB. Open it directly in Chrome or Edge on the connected PC.'),true):'')+
    (available?'<p class="small">'+t('Activez le débogage USB et fermez ADB sur le PC. Reproduisez le problème, puis lancez la collecte.','Enable USB debugging and close ADB on your PC. Reproduce the issue, then capture the logs.')+'</p>'+
    (capture?button('stopLogs',RotateCcw,t('Arrêter','Stop'),'light'):button('capture',Plug,t('Récupérer les logs','Capture logs'),'primary')):desktopLogs())+
    (available||reading||meta?'<p id="logStatus" class="small" role="status">'+esc(logStatus())+'</p>':'')+
    (meta?.rootGranted===false?note(t('adb root refusé. Collecte limitée aux journaux accessibles.','adb root denied. Only accessible logs can be read.'),true):'')+
    (meta?.rootUnknown?note(t('Droits ADB indéterminés.','ADB permissions unknown.'),true):'')+
    firefoxHelp()+(logError?note(esc(logMessage()),true):'')+
    (available&&!busy&&asRoot&&['root','reconnect','reauth','uid'].includes(logError?.step)?button('skipRoot',RotateCcw,t('Réessayer sans adb root','Retry without adb root'),'mini'):'')+'</section>'+
    '<section class="card map logmap">'+panel(ready?t('Rapport ouvert','Open report'):t('Journaux du profil','Profile logs'))+
    (ready?'<p>'+esc(meta?(meta.profile==='pc'?t('Import PC','PC import'):t(profiles[meta.profile][0],profiles[meta.profile][1]))+' · '+new Date(meta.start).toLocaleString(fr?'fr-FR':'en-GB'):t('Fichiers locaux','Local files'))+'</p>':
    '<p>'+plan.length+t(' fichiers prévus · lecture seule',' expected files · read only')+'</p>')+
    '<div class="logfiles">'+(ready?records:plan).map(({file},i)=>{
      const r=records[i]
      const status=r?logLabels()[r.status]+(r.clipped?t(' · tronqué',' · clipped'):''):file===stage?'…':''
      return '<button data-log="'+i+'" '+(ready?'':'disabled')+'><span>'+esc(file)+'</span>'+(status?'<b class="log-result '+(r?.status==='ok'&&!r.clipped?'done':!r||r.status==='import'?'plan':'wip')+'">'+status+'</b>':'')+'</button>'
    }).join('')+'</div>'+
    (quick?testerFields():'')+
    (ready?'<div class="actions">'+(meta?button('zip',Download,t('Télécharger le ZIP','Download ZIP'),'light'):'')+(!meta&&records.some(r=>r.file!=='manifest.json')?button('prepare',ShieldCheck,t('Masquer pour partager','Mask for sharing'),'primary'):'')+(!quick&&meta?.masked&&crypto.subtle?button('private',LockKeyhole,t('Rapport privé','Private report'),'primary'):'')+button('eraseLogs',X,t('Fermer','Close'),'light')+'</div>':'')+
    '<p class="small">'+(!available&&!ready?t('Masquage disponible après import.','Masking available after import.'):ready&&!meta?t('Les fichiers importés sont affichés tels quels.','Imported files are shown as supplied.'):
      (meta?.masked??mask)?t('Masquage partiel. Vérifiez le contenu avant de partager le ZIP.','Partial masking. Review the content before sharing the ZIP.'):t('Journaux bruts. Ils peuvent contenir des données personnelles.','Raw logs may contain personal data.'))+'</p></section></div>'+
    (ready?issueSummary()+filingPanel()+'<section class="card tablecard" id="viewer">'+panel(t('Lecteur de logs','Log viewer'))+
      '<div class="viewerbar"><div><label for="source">'+t('Journal','Log')+'</label>'+select('source',t('Journal','Log'),[['',t('Tous les fichiers','All files')],...records.map(r=>[esc(r.file),esc(r.file)])],esc(selected))+'</div>'+
      '<div><label for="find">'+t('Rechercher','Search')+'</label><input id="find" type="search" maxlength="120" placeholder="LibreHU, Goodix, MCU…" value="'+esc(query)+'"></div>'+
      check('errorsOnly',t('Erreurs et alertes','Errors and warnings'),errorsOnly)+'</div><p class="small" role="status" id="count"></p><pre id="lines" tabindex="0"></pre></section>':'')+
    (ownerPreview||desktopGitHub?'<section class="card tablecard">'+panel(t('Rapports privés','Private reports'))+
    '<p class="small">'+t('Ouvrez un fichier .lhu avec son code, un ZIP ou des fichiers TXT et LOG. Après masquage, utilisez « Rapport privé » pour chiffrer les journaux.','Open an .lhu file with its code, a ZIP, or TXT and LOG files. After masking, use “Private report” to encrypt the logs.')+'</p>'+
    (ownerPreview?'<div class="actions pcbar">'+button('issueCode',FileDown,t('Créer une invitation','Create invitation'),'mini')+'<a href="https://github.com/LibreHU/LibreHU-diagnostics/tree/main/reports" rel="noreferrer" target="_blank">'+t('Consulter le dépôt privé','Browse private repository')+'</a></div>':'')+
    '<p class="small">'+(desktopGitHub?t('Mode GitHub actif. Le bouton d’envoi classe le fichier chiffré dans LibreHU/LibreHU-diagnostics. Le code reste sur votre PC.','GitHub mode is on. Encrypted reports go to LibreHU/LibreHU-diagnostics. The code stays on your computer.'):relayEnabled?t('Envoi sur invitation au dépôt privé LibreHU/LibreHU-diagnostics.','Invitation-only uploads to the private LibreHU/LibreHU-diagnostics repository.'):t('Transmettez le .lhu en privé au mainteneur et le code séparément. Ouvrez le .lhu ici pour préparer son classement dans le dépôt privé.','Give the maintainer the .lhu privately and the code separately. Open the .lhu here to prepare it for the private repository.'))+'</p>'+'</section>':'')+
    '<section class="card tablecard">'+panel(t('Depuis un PC','From a PC'))+
    '<p class="small">'+t('Avec ADB installé, ouvrez un dossier vide dans PowerShell ou un terminal. Les commandes créent des fichiers bruts sur le PC, sans masquage.','With ADB installed, open an empty folder in PowerShell or a terminal. Commands save raw, unmasked files on your PC.')+'</p>'+
    (available?desktopLogs():'')+
    '<div class="line pcbar"><details><summary>'+t('Voir les commandes','View commands')+' ('+commands.length+')</summary></details>'+button('copyAll',Copy,t('Copier le profil','Copy profile'),'mini')+'</div>'+
    '<div id="cmdList" hidden>'+commands.map((c,i)=>row(c,'pc'+i)).join('')+'</div>'+
    '<details><summary>'+t('Suivre en direct avec ADB','Live ADB logs')+'</summary>'+
    (asRoot?'<p class="small">'+t('Une seule fois avant les deux captures','Run once before starting both captures')+'</p>'+row(prepareRoot.join('\n'),'liveRoot'):'')+
    '<p class="small">'+t('Une fenêtre par commande avant de reproduire la panne. Ctrl+C pour arrêter. Le noyau doit accepter dmesg -w.','One terminal per command before reproducing the issue. Stop with Ctrl+C. Kernel capture requires dmesg -w support.')+'</p>'+live.map((c,i)=>row(c,'live'+i)).join('')+'</details></section>'
  bindFirefox()
  for(const s of ['#logProfile','#mask','#root','#openLogs'])if($(s))$(s).disabled=!!capture||reading
  if($('#skipRoot'))$('#skipRoot').onclick=()=>{asRoot=false;startLogs()}
  $('#logProfile').onchange=e=>{profile=e.target.value;logsView()}
  $('#root').onchange=e=>{asRoot=e.target.checked;logsView()}
  $('#winLogs').onclick=()=>save('LibreHU-'+profile+'.cmd',pcScript(profile,asRoot,true),'text/plain')
  $('#shLogs').onclick=()=>save('LibreHU-'+profile+'.sh',pcScript(profile,asRoot,false),'text/plain')
  if(available)$('#mask').onchange=e=>{mask=e.target.checked;logsView()}
  if($('#browseInbox')){
    $('#browseInbox').disabled=!!capture||reading
    $('#browseInbox').onclick=()=>browseInbox()
  }
  if(ownerPreview)$('#issueCode').onclick=createInvite
  $('#openLogs').onclick=()=>$('#openLogsFile').click()
  $('#openLogsFile').multiple=true
  $('#openLogsFile').onchange=e=>openLogs([...e.target.files])
  if(capture){
    $('#stopLogs').disabled=stage==='pick'
    $('#stopLogs').onclick=()=>capture.abort(Error('cancel'))
  }else if(available){
    $('#capture').disabled=busy||reading
    $('#capture').onclick=startLogs
  }
  $('.pcbar details').ontoggle=e=>{if(e.target.isConnected)$('#cmdList').hidden=!e.target.open}
  $('#copyAll').onclick=()=>copy(commands.join('\n'))
  commands.forEach((c,i)=>$('#pc'+i).onclick=()=>copy(c))
  if(asRoot)$('#liveRoot').onclick=()=>copy(prepareRoot.join('\n'))
  live.forEach((c,i)=>$('#live'+i).onclick=()=>copy(c))
  if(quick)bindTester()
  if(ready){
    $('#eraseLogs').onclick=()=>{clearLogs();logsView()}
    if($('#prepare'))$('#prepare').onclick=()=>{
      const known=new Set(planLogs('full').map(r=>r.file))
      const items=records.filter(r=>r.file!=='manifest.json').map((r,i)=>({
        file:known.has(r.file)?r.file:'import-'+(i+1)+'.txt',text:redact(r.text),status:'ok'
      }))
      if(items.reduce((sum,r)=>sum+new TextEncoder().encode(r.text).length,0)>limit){
        toast(t('Sélectionnez moins de fichiers (32 Mio maximum).','Select fewer files (32 MiB maximum).'));return
      }
      clearLogs();records=items
      meta={profile:'pc',start:new Date().toISOString(),masked:true,total:records.length,complete:true}
      logsView();$('#viewer').scrollIntoView()
    }
    if($('#private'))$('#private').onclick=shareReport
    if($('#fileGithub'))$('#fileGithub').onclick=async e=>{
      const btn=e.currentTarget
      btn.disabled=true
      btn.disabled=await sendGithub(repositoryFile,$('#fileStatus'))
    }
    if($('#packReport'))$('#packReport').onclick=()=>{
      const {path,bytes,ticket}=repositoryFile
      save('LibreHU-GitHub-'+ticket+'.zip',zipSync({[path]:bytes},{level:0}),'application/zip')
    }
    if(meta)$('#zip').onclick=()=>save('LibreHU-'+meta.profile+'-'+meta.start.replace(/[:.]/g,'-')+'.zip',archive(records,meta),'application/zip')
    for(const b of document.querySelectorAll('[data-log]'))b.onclick=()=>{
      selected=records[b.dataset.log].file;$('#source').value=selected;showLines();$('#lines').focus()
    }
    $('#source').onchange=e=>{selected=e.target.value;showLines()}
    $('#find').oninput=e=>{query=e.target.value;clearTimeout(searchTimer);searchTimer=setTimeout(showLines,200)}
    $('#errorsOnly').onchange=e=>{errorsOnly=e.target.checked;showLines()}
    showLines()
  }
}
function clearLogs(){
  draft=null
  clearTimeout(searchTimer)
  selected=query=logError=stage=''
  errorsOnly=false;records=[];meta=null;repositoryFile=null
}
function showLines(){
  if(!$('#lines'))return
  const term=query.trim().toLowerCase(),rows=new Array(500)
  let count=0
  for(const r of records){
    if(selected&&r.file!==selected)continue
    let pos=0,n=0
    while(pos<r.text.length){
      const next=r.text.indexOf('\n',pos),end=next===-1?r.text.length:next
      const line=r.text.slice(pos,end)
      n++;pos=end+1
      if(term&&!line.toLowerCase().includes(term))continue
      if(errorsOnly&&!/\b(?:E|W|F|error|warn(?:ing)?|fatal|exception|denied|failure|failed|timeout|panic|oops)\b|<[0-4]>/i.test(line))continue
      rows[count++%500]=(selected?'':r.file+':')+n+'  '+line.slice(0,1200)+(line.length>1200?'…':'')
    }
  }
  $('#count').textContent=count.toLocaleString(fr?'fr-FR':'en-GB')+(count===1?t(' ligne',' line'):t(' lignes',' lines'))+(count>500?t(' · 500 dernières affichées',' · showing last 500'):'')
  $('#lines').textContent=count?(count>500?rows.slice(count%500).concat(rows.slice(0,count%500)):rows.slice(0,count)).join('\n'):t('Aucune ligne à afficher.','No lines to show.')
  $('#lines').scrollTop=$('#lines').scrollHeight
}
async function openLogs(files){
  if(!files.length||capture||reading)return
  reading=true;logsView()
  try{
    const isZip=files.length===1&&/\.zip$/i.test(files[0].name)
    if(files.length>100||files.reduce((n,f)=>n+f.size,0)>limit*(isZip?4:2)||new Set(files.map(f=>f.name)).size!==files.length)throw Error()
    let items,filing=null
    if(files.length===1&&/\.lhu$/i.test(files[0].name)){
      const bytes=new Uint8Array(await files[0].arrayBuffer())
      items=await unlock(bytes,'',(rows,ticket)=>{
        const path=filingPath(rows,ticket)
        if(path&&bytes.length<=12*1024*1024)filing={path,bytes,ticket}
      })
      if(!items)return
    }
    else if(isZip){
      const bytes=new Uint8Array(await files[0].arrayBuffer())
      const zip=repositoryZip(bytes)
      if(zip.paths.length){reading=false;queueMicrotask(()=>browseInbox(zip));return}
      items=readZip(bytes)
    }
    else{
      if(files.some(f=>!/^.{1,120}\.(txt|log)$/i.test(f.name)))throw Error()
      items=await Promise.all(files.map(async f=>({file:f.name,text:await f.text(),status:'import'})))
    }
    if(items.some(r=>/^LibreHU · [0-9a-f]{16}\r?\nExpiration UTC · /.test(r.text)))throw Error('invite')
    clearLogs();records=items;repositoryFile=filing
  }catch(e){logError=e.message==='invite'?'invite':'import'}
  finally{reading=false;if(tab==='logs')logsView()}
}
async function startLogs(){
  if(busy||reading)return
  if(records.length&&!confirm(t('La nouvelle collecte remplacera le rapport ouvert. Continuer ?','A new capture will replace the open report. Continue?')))return
  busy=true;capture=new AbortController()
  const plan=logPlan()
  stage='pick';logError='';logsView()
  try{
    await collect(plan,mask,capture.signal,file=>{
      if(file==='open'){
        clearLogs()
        meta={start:new Date().toISOString(),profile,masked:mask,root:asRoot,total:plan.length,complete:false}
      }
      if(file==='root-unknown'){meta.rootUnknown=true;return}
      if(file==='root-ok'||file==='root-denied'){meta.rootGranted=file==='root-ok';return}
      stage=file
      if(tab==='logs')logsView()
    },row=>records.push(row),asRoot)
    meta.complete=true
  }catch(e){
    logError=e.message==='limit'?'limit':usbFailure(e,stage)
    if(meta&&!meta.complete)meta.interruption=logError
  }finally{
    busy=false;capture=null;stage=''
    if(!records.length)meta=null
    if(tab==='logs'||tab==='adb')render()
    if(tab!=='logs')toast(t('Collecte des logs arrêtée','Log capture ended'))
  }
}
const endpoint=document.querySelector('meta[name=librehu-relay]')?.content
const relayEnabled=!!endpoint
const reportsUrl=endpoint==='enabled'?'/api/reports':endpoint+'/api/reports'
const ownerPreview=!!document.querySelector('meta[name=owner-preview]')
async function registerInvite(code){
    const result=await fetch('/api/invitations',{method:'POST',headers:{'X-LibreHU-Invite':await proof(code)},redirect:'error',signal:AbortSignal.timeout(10000)})
    if(result.status!==201)throw Error()
    const data=await result.json()
    if(data.ticket!==await ticketFor(code))throw Error()
    save('LibreHU-invitation-'+data.ticket+'.txt',['LibreHU · '+data.ticket,'Expiration UTC · '+data.expires,'',code,'',t('Conserver le code pour ouvrir le fichier .lhu. Un seul envoi. Ne jamais le publier.','Keep the code to open the .lhu file. Single use only. Never publish this code.')].join('\n'),'text/plain')
    return data.ticket
}
async function createInvite(){
  const b=$('#issueCode')
  b.disabled=true
  try{
    await registerInvite(newCode())
    toast(t('Invitation de 48 h. Gardez une copie du code.','48-hour invitation. Keep a copy of the code.'))
  }catch{toast(t('Invitation indisponible.','Invitation unavailable.'))}
  finally{b.disabled=false}
}
function reportFields(){
  const data=infer(records)
  const field=(id,label,hint,n,v='')=>'<label for="'+id+'">'+label+'</label><input id="'+id+'" maxlength="'+n+'" autocomplete="off" placeholder="'+hint+'" value="'+esc(v)+'">'
  return '<div class="reportgrid"><div><label for="platform">'+t('Plateforme','Platform')+'</label>'+
    select('platform',t('Plateforme','Platform'),families.map(f=>[f,f==='OTHER'?t('Autre','Other'):f]),data.family)+'</div><div>'+
    field('unitModel',t('Modèle de l’unité','Device model'),'JCAC10003, UJC201…',48,data.model)+'</div></div>'+
    field('firmware',t('Version du firmware','Firmware version'),'LineageOS 15.1 r81, 21R7…',96,data.firmware)+
    '<p class="small">'+t('Vérifiez le modèle et la version. Évitez les données personnelles.','Check the model and version. Leave out personal details.')+'</p>'+
    '<code id="folder" '+(desktopGitHub||ownerPreview?'':'hidden')+'></code>'+
    field('nickname',t('Pseudo','Nickname'),t('Votre pseudo','Your nickname'),40)+
    '<label for="description">'+t('Bug rencontré','Bug description')+'</label><textarea id="description" rows="3" maxlength="4000" placeholder="'+t('Que faisiez-vous ? Que s’est-il passé ? Comment reproduire le problème ?','What were you doing? What happened? How can we reproduce it?')+'"></textarea>'+
    '<p class="small">'+t('Votre pseudo et votre message sont chiffrés avec les logs.','Your nickname and message are encrypted with the logs.')+'</p>'
}
function reportData(){
  return {family:$('#platform').value,model:$('#unitModel').value.trim(),firmware:$('#firmware').value.trim(),
    nickname:$('#nickname').value.trim(),description:$('#description').value.trim()}
}
function issueSummary(){
  const issue=records.find(r=>r.file==='signalement.txt')
  if(!issue)return ''
  return '<section id="issueSummary" class="card tablecard">'+panel(t('Signalement','Bug report'))+'<pre>'+esc(issue.text.slice(0,4400))+'</pre></section>'
}

const desktopGitHub=location.hostname==='127.0.0.1'&&!!document.querySelector('meta[name=librehu-desktop]')
const diagnostics='https://github.com/LibreHU/LibreHU-diagnostics'
const githubLink=(route,label)=>'<a href="'+diagnostics+route+'" target="_blank" rel="noopener noreferrer">'+label+'</a>'
const githubLabel=()=>t('Envoyer sur GitHub','Send to GitHub')
async function sendGithub({path,bytes,ticket},status){
  status.textContent=t('Envoi à LibreHU/LibreHU-diagnostics…','Sending to LibreHU/LibreHU-diagnostics…')
  try{
    const response=await fetch('./send',{method:'POST',headers:{'Content-Type':'application/octet-stream','X-LibreHU-Path':path},
      body:bytes,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(190000)})
    const data=await response.json()
    if(response.status!==200||data.ticket!==ticket||data.path!==path)throw Error(data.error||'network')
    status.innerHTML=githubLink('/blob/main/'+path,t('Rapport vérifié sur GitHub · ','Verified on GitHub · ')+ticket)
    return true
  }catch(e){
    status.textContent=({
      auth:t('Reconnectez GitHub CLI avec gh auth login.','Sign in again using gh auth login.'),
      access:t('Accès refusé. Vérifiez le compte GitHub et ses droits d’écriture sur le dépôt privé.','Access denied. Check your GitHub account and private repository write access.'),
      invalid:t('Fichier ou chemin invalide.','Invalid file or path.'),
      limit:t('Limite GitHub atteinte. Réessayez plus tard.','GitHub rate limit reached. Try later.'),
      conflict:t('Une autre version existe déjà. Aucun fichier remplacé.','Another version exists. No file was replaced.')
    })[e.message]||t('Envoi non confirmé. Gardez le .lhu et le code. Vérifiez la connexion et laissez le terminal ouvert pour réessayer.','Upload unconfirmed. Keep the .lhu and code. Check connectivity and leave the terminal open to retry.')
    return false
  }
}
function filingPanel(){
  if(!repositoryFile)return ''
  return '<section class="card repo-pack">'+panel(t('Classer dans le dépôt privé','File in private repository'))+
    '<p class="small">'+t('Mainteneurs uniquement. Vérifiez le chemin. Le ZIP contient uniquement le rapport chiffré, sans son code.','Maintainers only. Check the path. The ZIP contains only the encrypted report, without its code.')+'</p>'+
    '<p><code>'+esc(repositoryFile.path)+'</code></p>'+
    (desktopGitHub?'<div class="actions">'+button('fileGithub',ShieldCheck,githubLabel(),'primary')+'</div><p role="status" id="fileStatus"></p>':'')+
    '<div class="actions">'+button('packReport',Download,t('Préparer le ZIP GitHub','Prepare GitHub ZIP'),'primary')+
    githubLink('/upload/main',t('Ouvrir le dépôt pour ajouter le dossier','Open the repository to add the folder'))+'</div>'+
    '<p class="small">'+t('Décompressez le ZIP. Dans LibreHU/LibreHU-diagnostics, vérifiez la mention Private. Glissez le dossier reports à la racine et confirmez le commit. Le fichier reste dans l’historique Git.','Extract the ZIP. Check that LibreHU/LibreHU-diagnostics is marked Private. Drop the reports folder at the root and commit. Git history retains the file.')+'</p></section>'
}

function shareReport(){
  const local=!relayEnabled
  const dlg=document.createElement('dialog')
  dlg.setAttribute('aria-labelledby','sendTitle')
  dlg.className='share'
  dlg.innerHTML='<div class="line"><h2 id="sendTitle">'+icon(LockKeyhole)+t('Rapport privé','Private report')+'</h2>'+tiny('closeSend',X,t('Fermer','Close'))+'</div>'+
    '<div class="report-layout"><section><h3>'+t('Votre signalement','Your report')+'</h3>'+reportFields()+'</section>'+
    '<section><h3>'+(desktopGitHub?githubLabel():local?t('Copie chiffrée','Encrypted copy'):t('Invitation et envoi','Invitation and submission'))+'</h3>'+
    (desktopGitHub?note(t('L’envoi enregistre le .lhu dans l’historique privé de LibreHU/LibreHU-diagnostics via GitHub CLI. Gardez le code séparément.','Sending stores the .lhu in the private history of LibreHU/LibreHU-diagnostics using GitHub CLI. Keep the code separately.')):local?note(t('Le fichier reste sur votre appareil. Envoyez le .lhu en privé au mainteneur et le code par un canal séparé.','The file stays on your device. Share the .lhu privately with the maintainer and send the code separately.')):
      '<p class="small">'+t('Sur invitation, le rapport chiffré est conservé dans l’historique Git du dépôt privé LibreHU/LibreHU-diagnostics.','By invitation, encrypted reports are stored in the Git history of the private LibreHU/LibreHU-diagnostics repository.')+'</p>')+
    (local?'':'<div class="actions invitationActions">'+
    (ownerPreview?button('ownInvite',FileDown,t('Créer mon invitation','Create my invitation'),'mini'):'')+
    fileButton('sendReceipt',t('Charger l’invitation','Load invitation'),'.txt','light')+'</div>')+
    '<label for="invite">'+t('Code privé de 64 caractères','64-character private code')+'</label><input id="invite" type="password" maxlength="64" autocomplete="off" spellcheck="false">'+
    '<p class="small">'+(local?t('Un code unique a été généré. Conservez-le pour pouvoir ouvrir le fichier.','A unique code was generated. Save it to reopen the file.'):ownerPreview?t('Une invitation permet un envoi sous 48 h. Gardez le TXT pour relire le rapport.','One submission per invitation within 48 hours. Keep the TXT to reopen the report.'):t('Pour un envoi, utilisez l’invitation LibreHU. Conservez votre code pour relire le fichier.','Use your LibreHU invitation to submit. Keep your code to reopen the file.'))+'</p>'+
    '<div class="actions">'+button('generate',LockKeyhole,(local?t('Changer le code','New code'):t('Générer un code local','Generate local code')),'mini')+button('copyCode',Copy,t('Copier le code','Copy code'),'mini')+'</div>'+
    '<p class="small">'+t('Le masquage est partiel. Vérifiez les journaux avant de les partager.','Masking is partial. Check your logs before sharing.')+'</p>'+
    (local?'<div class="challenge"><label for="captcha">'+t('CAPTCHA · recopiez les cinq chiffres','CAPTCHA · enter the five digits')+'</label>'+
      '<div class="line"><canvas width="320" height="96" role="img" aria-label="'+t('Cinq chiffres à recopier. Utilisez le bouton Écouter pour la version audio.','Five digits. Use Listen for audio.')+'"></canvas>'+
      tiny('reloadChallenge',RotateCcw,t('Changer de CAPTCHA','New CAPTCHA'))+tiny('listenChallenge',Volume2,t('Écouter les chiffres','Listen to digits'))+'</div>'+
      '<input id="captcha" maxlength="5" autocomplete="off" inputmode="numeric" aria-describedby="challengeHint"><p id="challengeHint" class="small" role="status"></p></div>':'')+
    '<label class="tick"><input id="consent" type="checkbox">'+t('J’ai vérifié les données et conservé le code.','I reviewed the logs and saved the code.')+'</label>'+
    '<div role="status" id="sendWhy" class="note info"></div>'+
    '<div class="actions">'+button('seal',Download,t('Télécharger .lhu','Download .lhu'),local&&!desktopGitHub?'primary':'light')+
    (desktopGitHub?button('submitLog',ShieldCheck,githubLabel(),'primary'):!local?button('submitLog',ShieldCheck,t('Envoyer à LibreHU','Send to LibreHU'),'primary'):'')+'</div><p role="status" id="sendState"></p>'+'</section></div>'
  document.body.append(dlg)
  let sending=false,generated=false,sent=false,prepared=null
  dlg.oncancel=e=>{if(sending)e.preventDefault()}
  dlg.onclose=()=>{challenge?.stop();input.value='';dlg.remove()}
  $('#closeSend').onclick=()=>dlg.close()
  const input=$('#invite'),status=$('#sendState')
  let challenge=null
  if(local){input.value=newCode();input.readOnly=true}
  const sync=()=>{
    const valid=/^[a-f0-9]{64}$/.test(input.value)
    $('#seal').disabled=sending||!valid||!$('#consent').checked
    const issue=reportData(),path=folder(issue)
    $('#folder').textContent=validFolder(path)?'reports/'+path+'/':t('Modèle et version requis pour le classement.','Model and version required for filing.')
    {
      const needs=[]
      const [,model,version]=path.split('/')
      if(!model)needs.push(t('modèle','device model'))
      if(!version)needs.push(t('version du firmware','firmware version'))
      if(model&&version&&local&&!usableFolder(path))
        needs.push(t('modèle ou firmware sans nom de fichier réservé','model or firmware without reserved file names'))
      if(!issue.nickname)needs.push(t('pseudo','nickname'))
      if(!issue.description)needs.push(t('description du bug','bug description'))
      const reasons=[]
      if(needs.length)reasons.push(t('Champs à remplir — ','Complete these fields — ')+needs.join(', ')+'.')
      if(local){
        if(!challenge?.valid())reasons.push(t('Recopiez les cinq chiffres.','Enter the five digits.'))
      }else if(generated)reasons.push(ownerPreview?
        t('Ce code est local. Cliquez sur « Créer mon invitation » pour l’autoriser à envoyer ce rapport.','This code is local. Click “Create my invitation” to authorize it for submission.'):
        t('Ce code sert au téléchargement local. Chargez une invitation de LibreHU pour envoyer le rapport.','This code is for local downloads. Load a LibreHU invitation to submit.'))
      else if(!valid)reasons.push(input.value?
        t('Le code doit contenir 64 caractères hexadécimaux.','The code must contain 64 hexadecimal characters.'):
        ownerPreview?t('Créez ou chargez une invitation.','Create or load an invitation.'):t('Chargez une invitation ou saisissez son code.','Load an invitation or enter its code.'))
      if(!$('#consent').checked)reasons.push(t('Confirmez la vérification du rapport.','Confirm that you reviewed the report.'))
      const submitButton=$(local?'#seal':'#submitLog')
      submitButton.disabled=sending||(!desktopGitHub&&sent)||reasons.length>0||!validFolder(path)||!valid
      if(desktopGitHub){
        $('#submitLog').disabled=sent||submitButton.disabled
        $('#submitLog').setAttribute('aria-describedby','sendWhy sendState')
      }
      $('#sendWhy').textContent=sent||sending?'':reasons.join(' ')
      $('#sendWhy').hidden=!$('#sendWhy').textContent
      submitButton.setAttribute('aria-describedby','sendWhy sendState')
    }
    if(ownerPreview){
      $('#ownInvite').disabled=sending
      $('#ownInvite').hidden=!!input.value&&!generated
    }
    if(desktopGitHub)for(const item of document.querySelectorAll('.challenge input,.challenge button'))item.disabled=sending
    $('#copyCode').disabled=!valid||sending
    for(const id of ['#closeSend','#generate','#sendReceipt','#invite','#consent','#platform','#unitModel','#firmware','#nickname','#description'])if($(id))$(id).disabled=sending||(desktopGitHub&&sent&&!['#closeSend','#generate','#consent'].includes(id))
  }
  for(const id of ['#platform','#unitModel','#firmware','#nickname','#description'])$(id).oninput=()=>{prepared=null;status.textContent='';$('#consent').checked=false;sync()}
  input.oninput=()=>{generated=false;sent=false;status.textContent='';$('#consent').checked=false;sync()}
  if(ownerPreview)$('#ownInvite').onclick=async()=>{
    if(sending||(input.value&&!generated))return
    const code=generated?input.value:newCode()
    sending=true;sync()
    status.textContent=t('Création de l’invitation…','Creating invitation…')
    try{
      const ticket=await registerInvite(code)
      input.value=code;generated=false;sent=false;$('#consent').checked=false
      status.textContent=t('Invitation créée pour 48 h. Gardez le fichier TXT pour relire le rapport. Référence ','Invitation created for 48 h. Keep the TXT to reopen your report. Reference ')+ticket
    }catch{status.textContent=t('Création impossible. Vérifiez la connexion au relais. Aucun rapport envoyé.','Could not create an invitation. Check the relay. No report sent.')}
    finally{sending=false;sync()}
  }
  if(!local)$('#sendReceipt').onclick=()=>$('#sendReceiptFile').click()
  if(!local)$('#sendReceiptFile').onchange=async e=>{
    const f=e.target.files[0];e.target.value=''
    if(!f)return
    input.value='';input.oninput()
    try{
      const code=await receiptCode(f)
      if(!dlg.open||sending)return
      input.value=code;input.oninput()
      status.textContent=t('Invitation chargée · ','Invitation loaded · ')+await ticketFor(code)
    }catch{status.textContent=t('Fichier d’invitation invalide.','Invalid invitation file.')}
  }
  $('#generate').onclick=()=>{prepared=null;sent=false;generated=true;input.value=newCode();$('#consent').checked=false;sync();status.textContent=t('Copiez le code avant de fermer.','Copy the code before closing.')}
  $('#copyCode').onclick=async()=>{
    try{
      await navigator.clipboard.writeText(input.value)
      status.textContent=t('Code copié. Conservez-le hors du dépôt.','Code copied. Store it outside the repository.')
    }catch{prompt(t('Copiez ce code privé','Copy this private code'),input.value)}
  }
  $('#consent').onchange=sync
  const submit=async send=>{
    const code=input.value
    sending=true;sync()
    if(!sent)status.textContent=t('Chiffrement…','Encrypting…')
    try{
      const issue=reportData(),path=folder(issue)
      const files=[{file:'signalement.txt',text:ticketText(issue),status:'ok'},...records]
      const payload=prepared?.bytes??await seal(archive(files,{...meta,issue}),code)
      if(desktopGitHub&&payload.length<=12*1024*1024){
        const ticket=await ticketFor(code)
        const dest=prepared?.path??reportDestination({...meta,issue},ticket)
        if(!dest){status.textContent=t('Modèle ou firmware invalide.','Invalid model or firmware.');return}
        prepared={path:dest,bytes:payload,ticket}
        if(send){sent=await sendGithub(prepared,status);return}
      }
      if(!send){
        if(local&&payload.length>12*1024*1024){
          status.textContent=t('Rapport supérieur à 12 Mio. Choisissez un profil plus court.','Report exceeds 12 MiB. Choose a smaller profile.')
          return
        }
        const ticket=await ticketFor(code)
        save('LibreHU-'+new Date().toISOString().slice(0,10)+'_'+ticket+'.lhu',payload)
        if(!desktopGitHub)challenge?.refresh()
        if(!sent)status.textContent=t('Fichier chiffré. Conservez le code séparément.','Encrypted file. Keep the code separately.')
        return
      }
      if(payload.length>12*1024*1024){
        status.textContent=t('Limite d’envoi de 12 Mio. Choisissez un profil plus court.','12 MiB upload limit. Choose a smaller profile.')
        return
      }
      const result=await fetch(reportsUrl,{method:'POST',headers:{'Content-Type':'application/octet-stream','X-LibreHU-Invite':await proof(code),'X-LibreHU-Folder':path},
        body:payload,redirect:'error',referrerPolicy:'no-referrer',credentials:endpoint==='enabled'?'same-origin':'omit',signal:AbortSignal.timeout(80000)})
      if(result.status===403){status.textContent=t('Invitation invalide, expirée ou déjà utilisée. Chargez une nouvelle invitation ou effacez le code pour en créer une.','Invalid, expired or used invitation. Load a new invitation or clear the code to create one.');return}
      if(![200,201].includes(result.status))throw Error()
      const {ticket}=await result.json()
      if(ticket!==await ticketFor(code))throw Error()
      status.textContent=t('Rapport reçu · référence ','Report received · reference ')+ticket
      sent=true;catalogue=null
    }catch{status.textContent=t('Opération non confirmée. Gardez une copie locale et votre code.','Operation unconfirmed. Keep a local copy and your code.')}
    finally{sending=false;sync()}
  }
  if(local){
    challenge=setupChallenge($('.challenge'),t,sync)
    challenge.refresh()
  }
  $('#seal').onclick=()=>{if(!local||challenge.valid())submit(false)}
  if(!local||desktopGitHub)$('#submitLog').onclick=()=>{if(!sending&&!sent&&(!local||challenge.valid()))submit(true)}
  sync();dlg.showModal()
}
async function fromInbox(auth){
  const result=await fetch('/api/inbox',{method:'POST',headers:{'X-LibreHU-Invite':auth},
    redirect:'error',signal:AbortSignal.timeout(70000)})
  if(!result.ok)throw Error('fetch')
  return result
}
let catalogue=null
function browseInbox(local=null){
  if(capture||reading||$('#inbox'))return
  const dlg=document.createElement('dialog')
  dlg.id='inbox'
  dlg.setAttribute('aria-labelledby','inboxTitle')
  dlg.innerHTML='<div class="line"><h2 id="inboxTitle">'+icon(LockKeyhole,22)+t('Rapports reçus','Received reports')+'</h2>'+
    button('leaveInbox',ArrowRight,t('Fermer','Close'),'mini')+'</div>'+
    '<p class="small">'+t('Choisissez un rapport, puis ouvrez-le avec son invitation ou son code privé.','Select a report and unlock it with its invitation file or private code.')+'</p>'+
    (ownerPreview?'':'<p class="small">'+githubLink('/archive/refs/heads/main.zip',t('Télécharger le ZIP privé sur GitHub','Download private ZIP from GitHub'))+' · '+t('Accès réservé aux membres autorisés.','Authorized members only.')+'</p>')+
    '<div class="actions">'+(ownerPreview?button('remoteInbox',RotateCcw,t('Charger depuis GitHub','Load from GitHub'),'light'):'')+
    fileButton('localInbox',t('Archive du dépôt','Repository ZIP'),'.zip','light')+
    button('clearInbox',RotateCcw,t('Vider la liste','Clear list'),'mini')+'</div>'+
    '<p id="boxStatus" role="status" class="small"></p><div id="boxFilters"></div><div id="boxResults"></div>'
  document.body.append(dlg)
  const status=$('#boxStatus'),controls=$('#boxFilters'),results=$('#boxResults')
  let pending=false
  const labels={family:t('Plateforme','Platform'),model:t('Modèle','Device'),firmware:t('Firmware','Firmware')}
  function draw(){
    const rows=catalogue?.rows||[]
    controls.replaceChildren();results.replaceChildren()
    $('#clearInbox').hidden=!catalogue
    if(!catalogue){status.textContent=t('Ouvrez le ZIP du dépôt LibreHU-diagnostics, jusqu’à 128 Mio.','Open the LibreHU-diagnostics repository ZIP, up to 128 MiB.');return}
    const {filters}=catalogue
    function update(){
      let matches=rows
      for(const field of Object.keys(labels)){
        const control=$('#box-'+field)
        const options=[...new Set(matches.map(row=>row[field]))].sort()
        if(!options.includes(filters[field]))filters[field]=''
        control.replaceChildren(new Option(t('Tout','All'),''),...options.map(v=>new Option(v,v)))
        control.value=filters[field]
        if(filters[field])matches=matches.filter(r=>r[field]===filters[field])
      }
      const term=filters.search.trim().toLowerCase()
      matches=matches.filter(r=>r.path.toLowerCase().includes(term)).sort((a,b)=>
        (filters.order==='asc'?1:-1)*a.date.localeCompare(b.date)||a.path.localeCompare(b.path))
      status.textContent=(catalogue.local?t('Archive locale','Local ZIP'):'GitHub')+' · '+matches.length+' / '+rows.length+(rows.length===1?t(' rapport',' report'):t(' rapports',' reports'))
      const start=Math.min(filters.page,Math.max(0,Math.ceil(matches.length/30)-1))*30
      results.innerHTML='<div class="inboxRows">'+matches.slice(start,start+30).map((r,i)=>
        '<button data-received="'+i+'">'+icon(LockKeyhole,17)+'<span><strong>'+esc(r.model)+'</strong> · '+esc(r.family)+'<small>'+esc(r.firmware)+'</small></span><span>'+esc(r.date)+'<small>'+esc(r.ticket)+'</small></span>'+icon(ArrowRight,16)+'</button>').join('')+'</div>'+
        (matches.length?'':'<p>'+t('Aucun rapport correspondant.','No matching reports.')+'</p>')+
        (matches.length>30?'<div class="line"><button id="prevBox">'+t('Précédent','Previous')+'</button><span>'+(start/30+1)+' / '+Math.ceil(matches.length/30)+'</span><button class="btn text" id="nextBox">'+t('Suivant','Next')+'</button></div>':'')
      for(const b of results.querySelectorAll('[data-received]'))b.onclick=async()=>{
        const row=matches[start+Number(b.dataset.received)]
        const localRead=catalogue.local?.read
        let localBytes
        try{if(localRead)localBytes=localRead(row.path)}
        catch{status.textContent=t('Fichier endommagé.','Damaged report.');return}
        const items=await unlock(localBytes|| (async code=>{
          const res=await fromInbox(await proof(code))
          const bytes=new Uint8Array(await res.arrayBuffer())
          if(bytes.length>12*1024*1024)throw Error('fetch')
          return bytes
        }),row.ticket)
        if(!items||!dlg.open)return
        dlg.close();clearLogs();records=items
        if(tab==='logs'){logsView();($('#issueSummary')||$('#viewer')).scrollIntoView()}
      }
      if(matches.length>30){
        $('#prevBox').disabled=!start;$('#nextBox').disabled=start+30>=matches.length
        $('#prevBox').onclick=()=>{filters.page--;update()}
        $('#nextBox').onclick=()=>{filters.page++;update()}
      }
    }
    controls.innerHTML='<div class="boxFields">'+Object.entries(labels).map(([field,label])=>
      '<div><label for="box-'+field+'">'+label+'</label>'+select('box-'+field,label,[],'')+'</div>').join('')+
      '</div><div class="boxSearch"><input type="search" maxlength="96" id="boxTerm" aria-label="'+t('Rechercher un rapport','Search reports')+'" placeholder="'+t('Référence, version, date…','Reference, version, date…')+'" value="'+esc(filters.search)+'">'+
      select('boxOrder',t('Tri par date','Date order'),[['desc',t('Plus récents','Newest first')],['asc',t('Plus anciens','Oldest first')]],filters.order)+'</div>'
    for(const field of Object.keys(labels))$('#box-'+field).onchange=e=>{filters[field]=e.target.value;filters.page=0;update()}
    $('#boxOrder').onchange=e=>{filters.order=e.target.value;filters.page=0;update()}
    $('#boxTerm').oninput=e=>{filters.search=e.target.value;filters.page=0;update()}
    update()
  }
  async function load(source){
    if(pending)return
    pending=true
    const buttons=dlg.querySelectorAll('button:not(#leaveInbox):not([disabled]),input:not([disabled]),select:not([disabled])')
    buttons.forEach(b=>b.disabled=true)
    status.textContent=t('Lecture de la liste…','Loading reports…')
    try{
      const data=source||await (await fromInbox('list')).json()
      if(!dlg.open)return
      const rows=data.paths.map(reportPath).filter(Boolean)
      if(source&&!rows.length)throw Error('empty')
      catalogue={local:source,rows,filters:{search:'',order:'desc',page:0}}
      draw()
    }catch{
      if(dlg.open){
        draw()
        status.textContent=t('Chargement impossible. Vérifiez le relais ou ouvrez le ZIP du dépôt.','Could not load reports. Check the relay or open the repository ZIP.')
      }
    }finally{pending=false;buttons.forEach(b=>b.disabled=false)}
  }
  dlg.onclose=()=>dlg.remove()
  $('#leaveInbox').onclick=()=>dlg.close()
  $('#clearInbox').onclick=()=>{catalogue=null;draw()}
  if(ownerPreview)$('#remoteInbox').onclick=()=>load(null)
  $('#localInbox').onclick=()=>$('#localInboxFile').click()
  $('#localInboxFile').onchange=async e=>{
    const f=e.target.files[0];e.target.value=''
    if(!f)return
    try{
      if(f.size>128*1024*1024)throw Error('size')
      const zip=repositoryZip(new Uint8Array(await f.arrayBuffer()))
      if(dlg.open)await load(zip)
    }catch{status.textContent=t('ZIP du dépôt invalide ou trop grand.','Invalid or oversized repository ZIP.')}
  }
  dlg.showModal();draw()
  if(local||(!catalogue&&ownerPreview))load(local)
}

async function unlock(bytes,ticket='',onVerified=null){
  if(typeof bytes!=='function'&&isEnvelope(bytes)){
    const dlg=document.createElement('dialog')
    dlg.setAttribute('aria-labelledby','readerTitle')
    dlg.innerHTML='<h2 id="readerTitle">'+t('Rapport LibreHU','LibreHU report')+'</h2><p>'+t('Choisissez votre clé de lecture LibreHU. Elle reste sur cet appareil.','Choose your LibreHU reading key. It stays on this device.')+'</p>'+
      '<div class="actions">'+fileButton('readerKey',t('Ouvrir avec ma clé','Open with my key'),'.json','primary')+button('leaveReader',X,t('Annuler','Cancel'),'light')+'</div><p role="alert"></p>'
    document.body.append(dlg)
    return new Promise(resolve=>{
      dlg.onclose=()=>{dlg.remove();resolve(null)}
      $('#leaveReader').onclick=()=>dlg.close()
      $('#readerKey').onclick=()=>$('#readerKeyFile').click()
      $('#readerKeyFile').onchange=async e=>{
        const file=e.target.files[0];e.target.value=''
        try{
          if(!file||file.size>8192)throw Error()
          const {reader}=JSON.parse(await file.text())
          const rows=readZip(await unwrapReport(bytes,reader,ticket))
          if(dlg.open){resolve(rows);dlg.close()}
        }catch{dlg.querySelector('[role=alert]').textContent=t('Clé incorrecte ou rapport endommagé.','Wrong key or damaged report.')}
      }
      dlg.showModal()
    })
  }
  const dlg=document.createElement('dialog')
  dlg.setAttribute('aria-labelledby','decryptTitle')
  dlg.innerHTML='<h2 id="decryptTitle">'+icon(LockKeyhole)+t('Ouvrir le rapport privé','Open private report')+'</h2>'+
    (ticket?'<p>'+t('Référence ','Reference ')+esc(ticket)+'</p>':'')+
    fileButton('receipt',t('Charger l’invitation','Load invitation'),'.txt','light')+
    '<label for="secret">'+t('Code privé du rapport','Private report code')+'</label><input type="password" id="secret" autocomplete="off" maxlength="64"><p role="alert" id="unlockError"></p><div class="actions">'+
    button('decrypt',LockKeyhole,t('Déchiffrer','Decrypt'),'primary')+button('quit',RotateCcw,t('Annuler','Cancel'),'light')+'</div>'
  document.body.append(dlg)
  return new Promise(resolve=>{
    const secret=$('#secret'),error=$('#unlockError'),decrypt=$('#decrypt'),receipt=$('#receipt')
    dlg.onclose=()=>{secret.value='';dlg.remove();resolve(null)}
    $('#quit').onclick=()=>dlg.close()
    receipt.onclick=()=>$('#receiptFile').click()
    $('#receiptFile').onchange=async e=>{
      const file=e.target.files[0];e.target.value=''
      if(!file)return
      try{
        const code=await receiptCode(file)
        if(ticket&&await ticketFor(code)!==ticket)throw Error('ticket')
        if(dlg.open){error.textContent='';secret.value=code;decrypt.focus()}
      }catch{secret.value='';error.textContent=t('Invitation invalide ou destinée à un autre rapport.','Invalid invitation or wrong report.')}
    }
    secret.onkeydown=e=>{if(e.key==='Enter')decrypt.click()}
    decrypt.onclick=async()=>{
      const code=secret.value.trim()
      secret.disabled=decrypt.disabled=receipt.disabled=true
      error.textContent=t('Ouverture…','Opening…')
      try{
        if(ticket&&await ticketFor(code)!==ticket)throw Error('ticket')
        const input=typeof bytes==='function'?await bytes(code):bytes
        const data=await unseal(input,code)
        const rows=readZip(data)
        const reference=onVerified?await ticketFor(code):ticket
        if(dlg.open){onVerified?.(rows,reference);resolve(rows);dlg.close()}
      }catch(e){
        if(dlg.open)error.textContent=e.message==='fetch'?t('Rapport inaccessible. Vérifiez le relais.','Report unavailable. Check the relay.'):t('Code incorrect ou rapport endommagé.','Wrong code or damaged report.')
      }finally{secret.disabled=decrypt.disabled=receipt.disabled=false}
    }
    dlg.showModal()
  })
}

let currentRecipient=''
function readerSetup(){
  $('main').innerHTML=title(t('Clé de lecture LibreHU','LibreHU reading key'),t('Réservé au responsable des rapports.','For the reports administrator only.'))+
    '<section class="card logform"><p>'+t('Gardez le fichier JSON en lieu sûr. Sans lui, les rapports seront illisibles. Partagez uniquement la clé publique affichée ci-dessous.','Keep the JSON file safe. Without it reports cannot be opened. Share only the public key shown below.')+'</p>'+
    '<div class="actions">'+button('makeKey',Download,t('Créer et télécharger ma clé','Create and download my key'),'primary')+
    fileButton('loadReader',t('J’ai déjà le fichier JSON','I already have the JSON file'),'.json','light')+'</div>'+
    '<p role="status" id="keyStatus"></p><label for="publicKey">'+t('Clé publique','Public key')+'</label><textarea rows="6" readonly id="publicKey"></textarea>'+
    '<div class="actions">'+button('copyRecipient',Copy,t('Copier la clé publique','Copy public key'),'mini')+'</div></section>'
  const show=()=>{
    $('#publicKey').value=currentRecipient
    $('#copyRecipient').disabled=!currentRecipient
    $('#makeKey').disabled=!!currentRecipient
  }
  show()
  $('#copyRecipient').onclick=()=>copy(currentRecipient)
  $('#loadReader').onclick=()=>$('#loadReaderFile').click()
  $('#loadReaderFile').onchange=async e=>{
    const f=e.target.files[0];e.target.value=''
    if(!f)return
    $('#loadReader').disabled=$('#makeKey').disabled=true
    try{
      if(f.size>8192)throw Error()
      const {recipient,reader}=JSON.parse(await f.text())
      if(typeof recipient!=='string'||typeof reader!=='string'||recipient.length!==392)throw Error()
      const probe=await wrapReport(new Uint8Array([1]),recipient)
      await unwrapReport(probe.bytes,reader,probe.ticket)
      currentRecipient=recipient
      $('#keyStatus').textContent=t('Clé vérifiée sur cet appareil.','Key verified on this device.')
    }catch{if($('#keyStatus'))$('#keyStatus').textContent=t('Fichier de clé incorrect.','Invalid reading key file.')}
    finally{if($('#loadReader')){$('#loadReader').disabled=false;show()}}
  }
  $('#makeKey').onclick=async e=>{
    e.currentTarget.disabled=$('#loadReader').disabled=true
    try{
      const keys=await makeReader()
      save('LibreHU-private-reader.json',JSON.stringify(keys),'application/json')
      currentRecipient=keys.recipient
    }catch{if($('#keyStatus'))$('#keyStatus').textContent=t('Création impossible. Réessayez.','Could not create key. Try again.')}
    finally{if($('#loadReader')){$('#loadReader').disabled=false;show()}}
  }
}
function route(){
  if(location.hash==='#reader'){readerSetup();return}
  const invite=/^#logs\/([a-f0-9]{64})$/.exec(location.hash)
  if(invite){
    history.replaceState(null,'',location.pathname+location.search+'#logs')
    if(relayEnabled&&!ownerPreview&&!draft?.pending){testerCode=invite[1];draft=null}
  }
  const next=location.hash.slice(1)
  tab=['logs','adb','lk','read'].includes(next)?next:'read'
  render()
}
window.addEventListener('hashchange',route)
route()
