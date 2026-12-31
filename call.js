let call=null,ringFrom=null,ringTimer=0;
let ringInfo=null;
function closeRing(answered){if(ringInfo&&!answered)logCall(ringInfo.id,ringInfo.name,'missed');ringInfo=null;ringFrom=null;clearTimeout(ringTimer);document.getElementById('ring')?.remove();PhoneBridge.stopRing()}
const send=(to,data)=>db.from('signals').insert({sender:me,receiver:to,data}).then(ok);
const btn=(t,f)=>{const b=el('button',t,()=>f(b));b.style.flex='1';return b};
function overlay(){const d=el('div');d.style.cssText='position:fixed;inset:0;background:#000;z-index:9;display:flex;flex-direction:column;padding:8px';document.body.append(d);return d}
function hang(tell){
  PhoneBridge.stopRing();stopTone();if(!call)return;const c=call;call=null;
  if(tell)send(c.to,{type:'bye'});
  clearTimeout(c.timer);clearInterval(c.tick);clearInterval(c.micTick);PhoneBridge.micStop?.();if(c.audio)c.audio.close();if(c.pc)c.pc.close();if(c.stream)c.stream.getTracks().forEach(t=>t.stop());
  PhoneBridge.view(false);c.box.remove();
}
async function setup(to,title,offering){
  const box=overlay(),c=call={to,box};
  const video=el('video'),mine=el('canvas'),status=el('p',title+' · connecting…');
  video.poster='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';video.autoplay=true;video.playsInline=true;video.style.cssText='flex:1;min-height:0;width:100%';
  mine.width=270;mine.height=480;mine.style.cssText='position:absolute;top:8px;right:8px;width:28%;border-radius:10px';
  let third=true;
  const bar=row(
    btn('🎤',b=>{const t=c.stream&&c.stream.getAudioTracks()[0];if(!t)return alert('Microphone is not available.');t.enabled=!t.enabled;b.textContent=t.enabled?'🎤':'🔇'}),
    btn('📹',b=>{c.off=!c.off;b.textContent=c.off?'🚫':'📹'}),
    btn('🔄',()=>PhoneBridge.view(third=!third)),
    btn('📞 End',b=>{b.style.background='#c62828';hang(true)}));
  bar.lastChild.style.background='#c62828';
  box.append(status,video,mine,bar);
  const g=mine.getContext('2d'),img=new Image();
  img.onload=()=>{if(!c.off)g.drawImage(img,0,0,270,480)};
  c.tick=setInterval(()=>{if(c.off){g.fillRect(0,0,270,480);return}const f=PhoneBridge.frame();if(f)img.src='data:image/jpeg;base64,'+f},80);
  PhoneBridge.view(true);
  let stream=null;
  try{stream=await navigator.mediaDevices.getUserMedia({audio:true})}catch(e){}
  if(call!==c){stream?.getTracks().forEach(t=>t.stop());return null}
  if(!stream){stream=nativeMic(c);if(!stream.getTracks().length)alert('Microphone could not start. The call will continue without your voice.')}
  c.stream=stream;
  c.pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});
  c.stream.addTrack(mine.captureStream(12).getVideoTracks()[0]);
  c.stream.getTracks().forEach(t=>c.pc.addTrack(t,c.stream));
  if(offering&&!c.stream.getAudioTracks().length)c.pc.addTransceiver('audio',{direction:'recvonly'});
  c.pc.ontrack=e=>{video.srcObject=e.streams[0];status.textContent=title};
  c.pc.onconnectionstatechange=()=>{if(c.pc.connectionState==='failed')status.textContent='Could not connect on this network'};
  return c;
}
async function describe(pc,d){
  await pc.setLocalDescription(d);
  await new Promise(r=>{if(pc.iceGatheringState==='complete')return r();
    pc.onicegatheringstatechange=()=>pc.iceGatheringState==='complete'&&r();setTimeout(r,3000)});
  return pc.localDescription.toJSON();
}
async function startCall(o,title){
  if(call||ringFrom)return;
  const p=setup(o,title,true),c=call;
  try{
    if(!await p)return;
    logCall(o,title,'out');
    startTone();
    const offer=await describe(c.pc,await c.pc.createOffer());
    if(call!==c)return;
    await send(o,offer);
    if(call!==c){send(o,{type:'bye'});return}
    if(!c.answered)c.timer=setTimeout(()=>{if(call===c&&!c.answered){hang(true);alert('No answer')}},30000);
  }catch(e){if(call===c){alert('Call failed: '+e.message);hang(false)}}
}
let seen=0;
setInterval(async()=>{
  if(!me)return;
  const r=await db.from('signals').select().eq('receiver',me).gt('id',seen).gt('created',new Date(Date.now()-60000).toISOString()).order('id');
  for(const s of r.data||[]){
    if(s.id<=seen)continue;seen=s.id;
    const d=s.data,from=s.sender;
    if(d.type==='bye'){
      if(call&&call.to===from){hang(false);if(d.reason==='busy')alert('User is busy')}
      if(ringFrom===from)closeRing();
    }
    else if(d.type==='answer'&&call&&call.to===from){call.answered=true;clearTimeout(call.timer);stopTone();await call.pc.setRemoteDescription(d)}
    else if(d.type==='offer'){
      if(call||(ringFrom&&ringFrom!==from)){send(from,{type:'bye',reason:'busy'});continue}
      if(ringFrom===from)ringInfo=null;
      closeRing();ringFrom=from;
      const u=await db.from('profiles').select('username').eq('id',from).single(),name=u.data?.username||'Friend';
      if(ringFrom!==from||call)continue;
      ringInfo={id:from,name};
      const box=overlay();box.id='ring';
      PhoneBridge.notify(name+' is calling…',true);
      ringTimer=setTimeout(()=>closeRing(),35000);
      box.append(el('h3',name+' is calling…'),row(btn('✅ Accept',async()=>{
        closeRing(true);logCall(from,name,'in');
        const p=setup(from,name),c=call;
        try{
          if(!await p)return;
          await c.pc.setRemoteDescription(d);
          const answer=await describe(c.pc,await c.pc.createAnswer());
          if(call===c)await send(from,answer);
        }catch(e){if(call===c){alert('Call failed: '+e.message);hang(true)}}
      }),btn('❌ Reject',()=>{closeRing(true);logCall(from,name,'rejected');send(from,{type:'bye'})})));
    }
  }
},2000);

let lastMsg=null,latest=null;
setInterval(async()=>{
  if(!me)return;
  const r=await db.from('messages').select('id,sender,body').eq('receiver',me).order('id',{ascending:false}).limit(1);
  if(r.error)return;
  const m=r.data[0],id=m?m.id:0;
  if(lastMsg!==null&&id>lastMsg){
    const u=await db.from('profiles').select('username').eq('id',m.sender).single();
    latest={id:m.sender,name:u.data?.username||'Friend'};
    PhoneBridge.notify(latest.name+' sent you a message. Tap to check.',false);
  }
  lastMsg=id;
},3000);
function openLatest(){if(latest&&!call&&!document.getElementById('ring'))chat(latest.id,latest.name)}

function nativeMic(c){
  if(!PhoneBridge.micStart||!PhoneBridge.micStart())return new MediaStream();
  const ac=c.audio=new AudioContext(),out=ac.createMediaStreamDestination();let at=0;
  ac.resume();
  c.micTick=setInterval(()=>{
    const s=atob(PhoneBridge.micRead()),n=s.length>>1;if(!n)return;
    const buf=ac.createBuffer(1,n,16000),d=buf.getChannelData(0);
    for(let i=0;i<n;i++){let v=s.charCodeAt(2*i)|s.charCodeAt(2*i+1)<<8;if(v>32767)v-=65536;d[i]=v/32768}
    const src=ac.createBufferSource();src.buffer=buf;src.connect(out);
    at=Math.max(at,ac.currentTime+.05);if(at>ac.currentTime+.5)at=ac.currentTime+.05;
    src.start(at);at+=buf.duration;
  },80);
  return out.stream;
}
let tone=null;
function stopTone(){if(!tone)return;clearInterval(tone.tick);tone.ac.close();tone=null}
function startTone(){
  stopTone();const ac=new AudioContext();ac.resume();
  const beep=()=>{const o=ac.createOscillator(),g=ac.createGain();o.frequency.value=425;g.gain.value=.15;o.connect(g).connect(ac.destination);o.start();o.stop(ac.currentTime+1)};
  beep();tone={ac,tick:setInterval(beep,3000)};
}
async function ping(){
  if(!me)return;
  const r=await db.rpc('ping');if(r.error)return;
  online=new Set(r.data);
  document.querySelectorAll('[data-o]').forEach(d=>d.style.background=online.has(d.dataset.o)?'#00e676':'#777');
}
setInterval(ping,10000);setTimeout(ping,2000);
