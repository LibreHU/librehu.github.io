// Local friction only. GitHub authenticates and authorizes every repository write.
export function setupChallenge(root,t,changed){
  const canvas=root.querySelector('canvas'),input=root.querySelector('input')
  const help=root.querySelector('[role=status]'),speech=window.speechSynthesis
  const synth=()=>speech?.getVoices().filter(v=>v.localService&&v.lang.toLowerCase().startsWith(document.documentElement.lang))[0]
  let answer='',audio=null
  const stop=()=>{if(audio)speech.cancel();audio=null}
  function refresh(){
    stop()
    answer=Array.from(crypto.getRandomValues(new Uint8Array(5)),x=>String(x%10)).join('')
    input.value=''
    const c=canvas.getContext('2d')
    const css=getComputedStyle(canvas)
    c.fillStyle=css.backgroundColor
    c.fillRect(0,0,canvas.width,canvas.height)
    c.strokeStyle=css.color
    c.globalAlpha=.22
    for(let i=0;i<5;i++){
      c.beginPath();c.moveTo(0,Math.random()*96)
      c.lineTo(canvas.width,Math.random()*96);c.stroke()
    }
    c.globalAlpha=1
    c.fillStyle=css.color;c.font='bold 56px monospace';c.textAlign='center'
    for(let i=0;i<answer.length;i++){
      c.save();c.translate(40+60*i,62+Math.random()*12)
      c.rotate(Math.random()*.38-.19);c.fillText(answer[i],0,0);c.restore()
    }
    help.textContent=''
    changed()
  }
  const valid=()=>input.value===answer
  input.oninput=()=>{
    help.textContent=input.value.length===5&&!valid()?t('Chiffres incorrects. Réessayez.','Incorrect digits. Try again.'):''
    changed()
  }
  root.querySelector('#reloadChallenge').onclick=()=>{refresh();input.focus()}
  root.querySelector('#listenChallenge').onclick=()=>{
    stop()
    const voice=synth()
    if(!voice){
      // A screen reader can speak the digits without an online voice.
      help.textContent=answer.split('').join(' · ')
      return
    }
    audio=new SpeechSynthesisUtterance(answer.split('').join(', '))
    audio.voice=voice;audio.lang=voice.lang;audio.rate=.75
    audio.onerror=()=>{help.textContent=answer.split('').join(' · ')}
    speech.speak(audio)
  }
  return {valid,refresh,stop}
}
