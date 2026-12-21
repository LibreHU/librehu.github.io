import {zipSync,unzipSync,strToU8,strFromU8} from 'fflate'

// Read-only subset of the LibreHU diagnostic recipes. Never use imported text as a command.
const buffers='-b main -b system -b radio -b events -b crash'
const logcat='logcat -d -b all -v threadtime || logcat -d '+buffers+' -v threadtime'
const dump=s=>'dumpsys -t 15 '+s
const commands={
  dmesg:'dmesg', 'logcat-all':logcat,
  uptime:'date; uptime; cat /proc/uptime; uname -a',
  'dumpsys-librehu-service':dump('activity service org.librehu.service'),
  versions:'getprop ro.lineage.version; getprop ro.build.display.id; getprop ro.product.model; getprop ro.board.platform',
  'logd-taille':'logcat '+buffers+' -g',
  last_kmsg:'cat /proc/last_kmsg',pstore:'cat /sys/fs/pstore/console* /sys/fs/pstore/dmesg*',
  'recovery':'cat /tmp/recovery.log','recovery-last':'cat /cache/recovery/last_log',
  'power-kernel':'cat /sys/power/wake_lock; cat /d/suspend_stats; cat /d/wakeup_sources',
  'input-devices-proc':'cat /proc/bus/input/devices', interrupts:'cat /proc/interrupts',
  asound:'cat /proc/asound/cards; cat /proc/asound/pcm; ls -l /dev/snd',
  'pcm-status':'grep -H . /proc/asound/card0/pcm*/sub0/status',
  'proc-fm':'cat /proc/fm',
  'appli-fm':dump('package org.librehu.fm')+" | grep -E 'versionName|versionCode|codePath'",
  'dmesg-fm':"dmesg | grep -E 'FM|fm_|rds|RDS'",
  'airplane-mode':'settings get global airplane_mode_on',
  getprop:'getprop', meminfo:'cat /proc/meminfo', ps:'ps -A', modules:'lsmod',
  'logcat-all-end':logcat
}
const services=(...names)=>names.map(s=>{
  const id='dumpsys-'+s
  commands[id]=dump(s)
  return id
})
const base=['dmesg','logcat-all','uptime','dumpsys-librehu-service','versions','logd-taille']
const audio=services('audio','media.audio_policy','media.audio_flinger')
const boot=['last_kmsg','pstore','recovery','recovery-last']
const wake=['power-kernel','input-devices-proc','interrupts',...services('power','display','input','window'),...audio]
const calls=[...services('bluetooth_manager','telecom'),...audio,'asound','pcm-status']
const fm=['proc-fm','appli-fm','dmesg-fm',...audio,'asound']
const network=['airplane-mode',...services('wifi','connectivity','bluetooth_manager','location')]
export const profiles={
  basic:['Diagnostic LibreHU','LibreHU diagnostics',base],
  wake:['Veille, écran et tactile','Wake, display and touch',[...base,...wake,'logcat-all-end']],
  calls:['Appels Bluetooth et audio','Bluetooth calls and audio',[...base,...calls]],
  fm:['Radio FM et RDS','FM radio and RDS',[...base,...fm]],
  network:['Wi-Fi, Bluetooth et GPS','Wi-Fi, Bluetooth and GPS',[...base,...network]],
  boot:['Démarrage et recovery TWRP','Boot and TWRP recovery',['dmesg',...boot,'logcat-all','uptime','versions']],
  full:['Collecte étendue','Extended capture',[...new Set([...base,...boot,...wake,...calls,...fm,...network,'getprop','meminfo','ps','modules','logcat-all-end'])]]
}
export function planLogs(profile){
  return profiles[profile][2].map(id=>({file:id+'.txt',cmd:commands[id]}))
}
export const prepareRoot=['adb root','adb wait-for-device']
export function desktop(cmd,file){
  // Android shell quotes must survive both PowerShell and POSIX shells.
  return 'adb shell "'+cmd+'" > '+file
}
export const live=[
  'adb logcat -v threadtime > logcat-live.txt',
  'adb shell "dmesg -w" > dmesg-live.txt'
]
export function redact(text){
  return text.replace(/\b(?:[a-f\d]{2}[:-]){5}[a-f\d]{2}\b/ig,'[MAC]')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g,'[IP]')
    .replace(/[\w.+%-]{1,128}@[\w.-]{1,128}\.[a-z]{2,}/ig,'[EMAIL]')
    .replace(/(\b(?:[\w.]*serial(?:no|number)?|ssid|imei|imsi|iccid|android_id|pass(?:word|phrase)|psk|token|authorization|latitude|longitude|number|phone|tel|address)\b\]?\s*[:=]\s*).*$/gim,'$1[•••]')
    .replace(/[-+]?\d{1,3}\.\d{4,},\s*[-+]?\d{1,3}\.\d{4,}/g,'[GPS]')
    .replace(/\+\d(?:[ ()-]?\d){7,14}\b|\b0[1-9](?:[ .-]?\d{2}){4}\b/g,'[TEL]')
}
export function classify(out,err,code){
  if(/permission denied|not permitted|permission denial|access denied|unauthorized/i.test(err||out.slice(0,250)))return 'denied'
  if(code||err.trim()||/^(?:[^\n]{0,100}: )?(?:not found|no such file|can.t find service|no services match|dump timeout|error:)/im.test(out.slice(0,300)))return 'error'
  return out.trim()?'ok':'empty'
}
export const limit=32*1024*1024
export function archive(records,meta){
  const summary=records.map(({text,...row})=>row)
  const files={'manifest.json':strToU8(JSON.stringify({...meta,results:summary},null,2))}
  for(const item of records)files[item.file]=strToU8(item.text)
  return zipSync(files,{level:1})
}
export function readZip(bytes){
  if(bytes.length>limit*2)throw Error('size')
  let size=0,count=0
  const files=unzipSync(bytes,{filter:f=>{
    if(!/^[a-zA-Z0-9._-]{1,90}\.(?:txt|log)$/.test(f.name)&&f.name!=='manifest.json')return false
    size+=f.originalSize
    if(++count>102||size>limit*2||![0,8].includes(f.compression))throw Error('size')
    return true
  }})
  if(!count)throw Error('empty')
  return Object.entries(files).map(([file,data])=>({file,text:strFromU8(data),status:'import'}))
}

// Generated only from fixed profile commands. No user-controlled names or arguments.
export function pcScript(profile,root,windows){
  const plan=planLogs(profile)
  const reads=plan.map(({cmd,file})=>desktop(cmd,file)+' 2>&1')
  const prep=root?prepareRoot:[]
  if(windows)return [
    '@echo off','setlocal DisableDelayedExpansion','cd /d "%~dp0" || exit /b 1',
    'where adb.exe >nul 2>&1 || (echo Install Android Platform Tools first. & pause & exit /b 1)',
    'adb.exe get-state >nul || (echo Connect and authorize exactly one device. & pause & exit /b 1)',
    'set "DEST=LibreHU-'+profile+'-%RANDOM%-%RANDOM%"',
    'mkdir "%DEST%" || exit /b 1',
    ...prep.map(c=>c.replace(/^adb /,'adb.exe ')),
    'adb.exe get-state >nul || exit /b 1',
    ...reads.map(c=>c.replace(/^adb /,'adb.exe ').replace(' > ',' > "%DEST%\\').replace(' 2>&1','" 2>&1')),
    'powershell.exe -NoProfile -NonInteractive -Command "Compress-Archive -Path (Join-Path $env:DEST \'*.txt\') -DestinationPath ($env:DEST + \'.zip\') -ErrorAction Stop"',
    'if errorlevel 1 (echo Open the TXT files in %DEST%.) else (echo Open %DEST%.zip in LibreHU Toolbox.)',
    'echo Raw logs. Review before sharing.','pause',''
  ].join('\r\n')
  return [
    '#!/bin/sh','set -u','umask 077','cd "$(dirname "$0")" || exit 1',
    'command -v adb >/dev/null || { echo "Install Android Platform Tools first."; exit 1; }',
    'serial=$(adb get-serialno) || exit 1','[ -n "$serial" ] && [ "$serial" != unknown ] || exit 1',
    'export ANDROID_SERIAL="$serial"','adb get-state >/dev/null || exit 1',
    'dest=$(mktemp -d "LibreHU-'+profile+'.XXXXXXXX") || exit 1',
    ...prep,'adb get-state >/dev/null || exit 1','cd "$dest" || exit 1',...reads,
    'if command -v zip >/dev/null && zip -q "../$dest.zip" ./*.txt; then',
    '  echo "Open $dest.zip in LibreHU Toolbox."','else echo "Open the TXT files in $dest."; fi',
    'echo "Raw logs. Review before sharing."',''
  ].join('\n')
}

import {reportPath} from './report.mjs'
export function repositoryZip(bytes){
  if(bytes.length>128*1024*1024)throw Error('size')
  const entries=new Map()
  unzipSync(bytes,{filter:f=>{
    // GitHub's API prefixes the ZIP with the organization, unlike Download ZIP.
    const row=reportPath(f.name.replace(/^(?:LibreHU-)?LibreHU-diagnostics-[A-Za-z0-9._-]+\//,''))
    if(!row)return false
    if(entries.has(row.path)||entries.size>=10000||f.originalSize>12*1024*1024||![0,8].includes(f.compression))throw Error('invalid')
    entries.set(row.path,f.name)
    return false
  }})
  return {
    paths:[...entries.keys()],
    read(path){
      const name=entries.get(path)
      if(!name)throw Error('invalid')
      const data=unzipSync(bytes,{filter:f=>f.name===name})[name]
      if(!['LHU1','LHU2'].includes(strFromU8(data.subarray(0,4))))throw Error('invalid')
      return data
    }
  }
}
