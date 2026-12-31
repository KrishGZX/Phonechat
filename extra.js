const logKey=()=>'calls:'+me;
const calls=()=>{try{return JSON.parse(localStorage.getItem(logKey()))||[]}catch(e){return[]}};
function logCall(id,name,kind){try{localStorage.setItem(logKey(),JSON.stringify([{id,name,kind,at:Date.now()},...calls()].slice(0,50)))}catch(e){}}
function callHistory(){
  const names={out:'↗️ Outgoing',in:'↙️ Incoming',missed:'❌ Missed',rejected:'🚫 Rejected'};
  const list=calls().map(c=>card(row(el('button',c.name,()=>chat(c.id,c.name)),el('button','📹',()=>startCall(c.id,c.name))),
    el('div',names[c.kind]+' · '+new Date(c.at).toLocaleString())));
  screen(el('button','‹ Back',home),el('h3','Call history'),...(list.length?list:[el('p','No calls yet.')]),
    el('button','Clear history',()=>{localStorage.removeItem(logKey());callHistory()}));
}

function wav(parts){
  const size=parts.reduce((n,p)=>n+p.length,0),b=new Uint8Array(44+size),v=new DataView(b.buffer);
  const text=(at,s)=>[...s].forEach((c,i)=>b[at+i]=c.charCodeAt(0));
  text(0,'RIFF');v.setUint32(4,36+size,true);text(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
  v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);text(36,'data');v.setUint32(40,size,true);
  let at=44;for(const p of parts){b.set(p,at);at+=p.length}
  return new Blob([b],{type:'audio/wav'});
}
let recording=null;
function voiceButton(sendVoice){
  const b=el('button','🎤',()=>{
    if(recording)return recording.stop(true);
    if(call)return alert('You are in a call.');
    if(!PhoneBridge.micStart||!PhoneBridge.micStart())return alert('Microphone could not start.');
    const parts=[];let size=0,began=Date.now();
    const read=()=>{const s=atob(PhoneBridge.micRead()),p=Uint8Array.from(s,c=>c.charCodeAt(0));if(p.length&&size+p.length<=960000){parts.push(p);size+=p.length}};
    const tick=setInterval(()=>{
      if(call||!b.isConnected)return recording.stop(false);
      read();const s=Math.floor((Date.now()-began)/1000);b.textContent='⏹ '+s+'s';
      if(s>=30)recording.stop(true);
    },200);
    recording={async stop(keep){
      clearInterval(tick);recording=null;
      if(!call){if(keep)read();PhoneBridge.micStop()}
      b.textContent='🎤';
      if(!keep||size<8000)return;
      b.disabled=true;
      try{const path=me+'/'+Date.now()+'.wav';
        ok(await db.storage.from('photos').upload(path,wav(parts),{contentType:'audio/wav'}));
        await sendVoice(path)}
      catch(e){alert('Voice message was not sent.')}
      b.disabled=false;
    }};
  });
  return b;
}
async function attach(box,path){
  const u=await db.storage.from('photos').createSignedUrl(path,3600);if(!u.data)return;
  const e=el(path.endsWith('.wav')?'audio':'img');e.src=u.data.signedUrl;
  if(path.endsWith('.wav')){e.controls=true;e.style.width='100%'}
  box.append(e);
}

async function groups(){
  const list=ok(await db.from('groups').select('id,name').order('id',{ascending:false}));
  screen(el('button','‹ Back',home),el('h3','Groups'),el('button','➕ New group',newGroup),
    ...(list.length?list.map(g=>row(el('button','👥 '+g.name,()=>groupChat(g.id,g.name)))):[el('p','No groups yet.')]));
}
async function newGroup(){
  const fr=ok(await db.from('friends').select().eq('accepted',true));
  const ids=fr.map(f=>f.a===me?f.b:f.a);
  const users=ids.length?ok(await db.from('profiles').select('id,username').in('id',ids)):[];
  const picked=new Set(),name=el('input');name.placeholder='Group name';name.maxLength=30;name.style.width='100%';
  const rows=users.map(u=>row(el('button','⬜ '+u.username,function(){}))).map((r,i)=>{const b=r.firstChild,u=users[i];
    b.onclick=()=>{picked.has(u.id)?picked.delete(u.id):picked.add(u.id);b.textContent=(picked.has(u.id)?'✅ ':'⬜ ')+u.username};return r});
  const make=el('button','Create',async()=>{
    const n=name.value.trim();
    if(!n||!picked.size||picked.size>19)return alert('Enter a name and pick 1 to 19 friends.');
    make.disabled=true;
    const r=await db.rpc('create_group',{gname:n,members:[...picked]});
    if(r.error){make.disabled=false;return alert(r.error.message)}
    groupChat(r.data,n)});
  screen(el('button','‹ Back',groups),name,...(rows.length?rows:[el('p','Add friends first.')]),make);
}
async function groupMembers(id,title){
  const m=ok(await db.from('group_members').select('p:profiles(id,username)').eq('grp',id));
  screen(el('button','‹ Back',()=>groupChat(id,title)),el('h3',title+' · '+m.length+' members'),...m.map(x=>el('p',x.p.username)),
    el('button','Leave group',()=>popup('Leave '+title+'?',['Cancel'],['Leave',async()=>{ok(await db.from('group_members').delete().eq('grp',id).eq('uid',me));groups()},'#c62828'])));
}
function groupChat(id,title){
  const log=el('div'),i=el('input');i.placeholder='Message';i.maxLength=500;
  let last=0;
  const send=async m=>{ok(await db.from('group_messages').insert({grp:id,sender:me,...m}));load()};
  async function load(){
    const d=ok(await db.from('group_messages').select('*,p:profiles(username)').eq('grp',id).order('id',{ascending:false}).limit(30)).reverse();
    const top=d.length?d[d.length-1].id:0;
    if(top===last)return;last=top;
    const nodes=await Promise.all(d.map(async m=>{
      const b=el('div',0,0,'m'+(m.sender===me?' me':''));
      if(m.sender!==me)b.append(el('b',m.p.username));
      if(m.body)b.append(el('div',m.body));
      if(m.image)await attach(b,m.image);
      return b}));
    log.replaceChildren(...nodes);scrollTo(0,document.body.scrollHeight);
  }
  screen(row(el('button','‹ '+title,groups),el('button','ℹ️',()=>groupMembers(id,title))),log,
    row(i,voiceButton(path=>send({image:path})),el('button','Send',()=>{const t=i.value.trim();if(t){i.value='';send({body:t})}})));
  load();timer=setInterval(load,4000);
}
let lastGroup=null;
setInterval(async()=>{
  if(!me)return;
  const r=await db.from('group_messages').select('id,sender,g:groups(name)').neq('sender',me).order('id',{ascending:false}).limit(1);
  if(r.error)return;
  const m=r.data[0],id=m?m.id:0;
  if(lastGroup!==null&&id>lastGroup)PhoneBridge.notify('New message in '+m.g.name,false);
  lastGroup=id;
},5000);
