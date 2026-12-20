import {Adb,AdbDaemonTransport} from '@yume-chan/adb'
import {AdbDaemonWebUsbDeviceManager,AdbDaemonWebUsbDevice,AdbDefaultInterfaceFilter,matchFilters} from '@yume-chan/adb-daemon-webusb'
import AdbWebCredentialStore from '@yume-chan/adb-credential-web'
import {reportCmd,report} from './core.mjs'
import {redact,classify,limit} from './logs.mjs'

async function timed(work,ms,signal){
  let timer,abort
  try{
    signal?.throwIfAborted()
    return await Promise.race([work(),new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error('timeout')),ms)
      abort=()=>reject(Error('cancel'))
      signal?.addEventListener('abort',abort,{once:true})
    })])
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort)}
}

async function pickDevice(manager){
  if(typeof USBConnectionEvent==='function')return manager.requestDevice()
  // fox-webusb provides navigator.usb, but keeps USBConnectionEvent private.
  // Tango uses the global constructor only to synthesize a connect event after selection.
  const filters=[AdbDefaultInterfaceFilter]
  const raw=await navigator.usb.requestDevice({filters})
  if(!raw)return
  const iface=matchFilters(raw,filters)
  if(!iface)throw Error('usb')
  return new AdbDaemonWebUsbDevice(raw,iface,navigator.usb)
}

async function session(onSelect,run,signal,rootProgress){
  const manager=new AdbDaemonWebUsbDeviceManager(navigator.usb)
  let device=await pickDevice(manager)
  if(!device)throw Error('cancel')
  onSelect('open')
  let adb
  async function connect(again=false){
    adb=await timed(async()=>{
      const connection=await device.connect()
      signal?.throwIfAborted()
      onSelect(again?'reauth':'auth')
      return new Adb(await AdbDaemonTransport.authenticate({serial:device.serial,connection,
         credentialStore:new AdbWebCredentialStore('LibreHU Toolbox')}))
    },60000,signal)
  }
  async function close(){
    const transport=adb,raw=device.raw
    adb=null
    if(transport){
      try{
        await timed(()=>transport.close(),1500)
        // Tango owns the USB handle once authenticated. Its read cancellation
        // can finish before the Firefox bridge acknowledges closeDevice.
        for(let i=0;i<60&&raw.opened;i++)await new Promise(r=>setTimeout(r,25))
        return
      }catch{}
    }
    // A failed handshake or stalled transport may leave an unowned handle.
    try{if(raw.opened)await timed(()=>raw.close(),1500)}catch{}
  }
  async function reconnect(){
    const previous=device.raw
    rootProgress('reconnect')
    await close()
    let last
    for(let i=0;i<20;i++){
      await new Promise(resolve=>setTimeout(resolve,i?650:1500))
      signal.throwIfAborted()
      const list=await timed(()=>manager.getDevices(),4000,signal)
      const candidates=list.filter(({raw})=>raw===previous||
        (previous.serialNumber&&raw.serialNumber===previous.serialNumber&&raw.vendorId===previous.vendorId))
      if(candidates.length!==1)continue
      device=candidates[0]
      try{await connect(true);return}
      catch(e){
        signal.throwIfAborted()
        await close()
        // The interface can appear before adbd is ready. Never repeat root.
        if(!['NetworkError','NotFoundError','InvalidStateError'].includes(e.name)&&
           !(e instanceof AdbDaemonWebUsbDevice.DeviceBusyError)&&
           !/connection closed unexpectedly/i.test(e.message))throw e
        last=e
        rootProgress('reconnect')
      }
    }
    throw last||Error('reconnect')
  }
  async function uid(){
    rootProgress('uid')
    const shell=adb.subprocess.shellProtocol
    const text=await timed(async()=>shell?(await shell.spawnWaitText(['id -u'])).stdout:
      await adb.subprocess.noneProtocol.spawnWaitText(['id -u']),10000,signal)
    return text.trim()
  }
  try{
    await connect()
    if(rootProgress){
      rootProgress('root')
      let reply=''
      try{reply=await timed(()=>adb.createSocketAndWait('root:'),12000,signal)}
      catch(e){
        // Some ROMs disconnect USB before the root service returns its status.
        // Reconnect only to the same unit, then verify the effective UID.
        signal.throwIfAborted()
        if(['SecurityError','NotAllowedError'].includes(e.name))throw e
      }
      const restart=!/already running as root|cannot run as root|not allowed|denied/i.test(reply)
      if(restart)await reconnect()
      let value
      try{value=await uid()}
      catch(e){
        signal.throwIfAborted()
        if(restart||['SecurityError','NotAllowedError'].includes(e.name))throw e
        await reconnect()
        value=await uid()
      }
      rootProgress(value==='0'?'root-ok':/^\d+$/.test(value)?'root-denied':'root-unknown')
    }
    return await run(adb)
  }finally{await close()}
}
export function inspect(onSelect){
  return session(onSelect,adb=>timed(async()=>{
    onSelect('report')
    const shell=adb.subprocess.shellProtocol
    const text=shell ? (await shell.spawnWaitText([reportCmd])).stdout :
      await adb.subprocess.noneProtocol.spawnWaitText([reportCmd])
    return report(text)
  },30000))
}

// Drain the whole stream so large logs don't block subsequent commands. Keep the newest bytes.
async function tail(stream,max){
  if(!stream)return {text:'',clipped:false}
  const reader=stream.getReader(),buffer=new Uint8Array(max)
  let n=0
  try{
    for(;;){
      const {value,done}=await reader.read()
      if(done)break
      const part=value.subarray(Math.max(value.length-max,0))
      const start=(n+value.length-part.length)%max
      buffer.set(part.subarray(0,max-start),start)
      if(start+part.length>max)buffer.set(part.subarray(max-start))
      n+=value.length
    }
  }finally{reader.releaseLock()}
  const bytes=n<=max?buffer.subarray(0,n):new Uint8Array(max)
  if(n>max){bytes.set(buffer.subarray(n%max));bytes.set(buffer.subarray(0,n%max),max-n%max)}
  return {text:new TextDecoder().decode(bytes),clipped:n>max}
}
export function collect(plan,mask,signal,progress,add,root){
  return session(progress,async adb=>{
    const shell=adb.subprocess.shellProtocol||adb.subprocess.noneProtocol
    let left=limit
    for(const {cmd,file} of plan){
      signal.throwIfAborted()
      if(left<131072)throw Error('limit')
      progress(file)
      const [out,err,code]=await timed(async()=>{
        const proc=await shell.spawn([cmd],signal)
        return Promise.all([tail(proc.stdout||proc.output,Math.min(left-65536,8*1024*1024)),
          tail(proc.stderr,65536),proc.exited])
      },25000,signal)
      const raw=out.text+(err.text?'\n[stderr]\n'+err.text:'')
      const body=mask?redact(raw):raw
      const bytes=new TextEncoder().encode(body)
      const clipped=out.clipped||err.clipped||bytes.length>left
      const text=bytes.length<=left?body:new TextDecoder().decode(bytes.subarray(bytes.length-left))
      left-=bytes.length
      add({file,cmd,time:new Date().toISOString(),code:code??null,
        status:classify(out.text,err.text,code),clipped,text})
    }
  },signal,root?progress:null)
}

export function usbFailure(err,step){
  const name=err instanceof AdbDaemonWebUsbDevice.DeviceBusyError?'DeviceBusyError':
    ['SecurityError','NotAllowedError','NetworkError','NotFoundError','InvalidStateError',
      'NotSupportedError','AbortError','TypeError','QuotaExceededError','UnknownError','NotReadableError'].includes(err.name)?err.name:
      err.message==='timeout'?'Timeout':'Error'
  let reason=step
  if(step==='pick'&&(name==='NotFoundError'||err.message==='cancel'))reason='cancel'
  else if(err.message==='cancel'||name==='AbortError')reason='stop'
  else if(name==='DeviceBusyError')reason='busy'
  else if(step==='pick'&&['SecurityError','NotAllowedError'].includes(name))reason='permission'
  else if(step==='auth'&&['SecurityError','QuotaExceededError'].includes(name))reason='storage'
  else if(/\.txt$/.test(step))reason='read'
  return {name,step,reason}
}
