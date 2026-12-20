// Build-time configuration only. No origin is ever taken from a visitor's URL.
export function reportsPage(html,origin){
  const u=new URL(origin)
  if(u.origin!==origin||!(u.protocol==='https:'||u.protocol==='http:'&&['127.0.0.1','localhost'].includes(u.hostname)))throw Error('Use an exact HTTPS relay origin')
  if(!html.includes("connect-src 'none'")||!html.includes('<head>')||html.includes('name="owner-preview"'))throw Error('Expected the offline HTML')
  return html.replace("connect-src 'none'",'connect-src '+origin)
    .replace('<head>','<head><meta name="librehu-relay" content="'+origin+'">')
}
