export const families=['AC8227L','AC8257','OTHER']
export function infer(rows){
  const [lineage='',build='',model='',chip='']=(rows.find(r=>r.file==='versions.txt')?.text||'').split(/\r?\n/).map(x=>x.trim())
  const info=(model+' '+chip+' '+build).toUpperCase()
  const family=/8227L|JCAC10003/.test(info)?'AC8227L':/8257|UJC201/.test(info)?'AC8257':'OTHER'
  return {family,model,firmware:lineage||build}
}
function slug(s,n){
  return s.trim().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9._-]+/g,'-')
    .replace(/\.{2,}/g,'-').replace(/^[._-]+/,'').slice(0,n).replace(/[._-]+$/,'')
}
export function folder({family,model,firmware}){
  return [family,slug(model,48).toUpperCase(),slug(firmware,96).toLowerCase()].join('/')
}
export function validFolder(s){
  if(typeof s!=='string'||s.includes('..'))return false
  const [family,model,firmware,...more]=s.split('/')
  return !more.length&&families.includes(family)&&!!model&&!!firmware&&s===folder({family,model,firmware})
}
export function ticketText({family,model,firmware,nickname,description}){
  return [family+' · '+model,'Firmware · '+firmware,'@'+nickname,'',description].join('\n')
}

// Both the GitHub tree and local repository ZIPs are untrusted input.
export function reportPath(path){
  if(typeof path!=='string'||path.length>220)return null
  const m=/^reports\/([^/]+\/[^/]+\/[^/]+)\/(\d{4}-\d{2}-\d{2})_([0-9a-f]{16})\.lhu$/.exec(path)
  if(!m||m[0]!==path||!validFolder(m[1]))return null
  const when=Date.parse(m[2])
  if(!Number.isFinite(when)||new Date(when).toISOString().slice(0,10)!==m[2])return null
  const [family,model,firmware]=m[1].split('/')
  return {path,family,model,firmware,date:m[2],ticket:m[3]}
}

// Generate a repository path only after the caller has authenticated the .lhu.
// The original file name and free-text fields never determine any path component.
export function filingPath(items,ticket,date=new Date()){
  try{
    const manifests=items.filter(x=>x.file==='manifest.json')
    if(manifests.length!==1||!items.some(x=>x.file==='signalement.txt'))return null
    return reportDestination(JSON.parse(manifests[0].text),ticket,date)
  }catch{return null}
}
export function reportDestination({issue,masked,start},ticket,date=new Date()){
  if(masked!==true||!issue?.nickname?.trim()||!issue.description?.trim())return null
  const classification=folder(issue)
  if(!usableFolder(classification))return null
  // Use the authenticated capture date so reopening a file tomorrow cannot duplicate it.
  if(typeof start==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(start)&&Number.isFinite(Date.parse(start)))date=new Date(start)
  const path='reports/'+classification+'/'+date.toISOString().slice(0,10)+'_'+ticket+'.lhu'
  return reportPath(path)?.path??null
}
export function usableFolder(classification){
  return validFolder(classification)&&!classification.split('/').some(s=>/^(con|prn|aux|nul|com[1-9]|lpt[1-9])([.]|$)/i.test(s))
}
