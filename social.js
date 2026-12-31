const tag=p=>p.username+(p.creator?' 👑 Creator':'');
const nav=()=>row(el('button','🏠 Feed',()=>feed()),el('button','👥 People',people),el('button','💬 Chats',home),el('button','➕',newPost),el('button','👤',()=>profile(me)));
const card=(...c)=>{const d=el('div',0,0,'m');d.style.margin='8px 0';d.append(...c);return d};
async function photo(path){const u=await db.storage.from('photos').createSignedUrl(path,3600),g=el('img');if(u.data)g.src=u.data.signedUrl;return g}
async function feed(author){
  let q=db.from('posts').select('*,p:profiles!posts_author_fkey(username,creator,avatar),likes(uid),comments(count)').order('id',{ascending:false}).limit(20);
  if(author)q=q.eq('author',author);
  const posts=ok(await q);
  const cards=await Promise.all(posts.map(async x=>{
    let liked=x.likes.some(l=>l.uid===me),count=x.likes.length;
    const like=el('button','',async()=>{like.disabled=true;
      ok(liked?await db.from('likes').delete().eq('post',x.id).eq('uid',me):await db.from('likes').insert({post:x.id,uid:me}));
      liked=!liked;count+=liked?1:-1;draw();like.disabled=false});
    const draw=()=>like.textContent=(liked?'❤️ ':'🤍 ')+count;draw();
    const who=el('b',tag(x.p),()=>profile(x.author)),c=card(row(face(x.p.avatar),who));
    if(x.image)c.append(await photo(x.image));
    if(x.body)c.append(el('p',x.body));
    const last=x.author===me||users_me.creator
      ?el('button','Delete',()=>popup('Delete this post?',['Cancel'],['Delete',async()=>{ok(await db.from('posts').delete().eq('id',x.id));feed()},'#c62828']))
      :el('button','Report',async()=>{await db.from('post_reports').insert({post:x.id,reporter:me});alert('Reported')});
    c.append(row(like,el('button','💬 '+x.comments[0].count,()=>comments(x.id)),last));
    return c}));
  screen(nav(),...(cards.length?cards:[el('p','No posts yet.')]));
}
async function comments(id){
  const list=ok(await db.from('comments').select('*,p:profiles!comments_author_fkey(username,creator,avatar)').eq('post',id).order('id'));
  const i=el('input');i.placeholder='Add a comment';i.maxLength=300;
  screen(el('button','‹ Back',()=>feed()),...list.map(c=>card(el('b',tag(c.p)),el('div',c.body))),
    row(i,el('button','Send',async()=>{const t=i.value.trim();if(!t)return;ok(await db.from('comments').insert({post:id,author:me,body:t}));comments(id)})));
}
function newPost(){
  const t=el('input');t.placeholder='Write something…';t.maxLength=500;t.style.width='100%';
  let picked=null;
  const imgs=JSON.parse(PhoneBridge.photos()).map(n=>{const g=el('img');g.src='data:image/jpeg;base64,'+PhoneBridge.photo(n);
    g.style.cssText='width:31%;margin:1%;border:3px solid transparent;box-sizing:border-box';
    g.onclick=()=>{if(picked)picked.style.borderColor='transparent';picked=picked===g?null:g;if(picked)g.style.borderColor='#00e676'};return g});
  const b=el('button','Post',async()=>{
    const body=t.value.trim();if(!body&&!picked)return;b.disabled=true;
    try{let image=null;
      if(picked){image=me+'/'+Date.now()+'.jpg';ok(await db.storage.from('photos').upload(image,await (await fetch(picked.src)).blob(),{contentType:'image/jpeg'}))}
      ok(await db.from('posts').insert({author:me,body,image}));feed()}
    catch(e){b.disabled=false}});
  b.style.width='100%';
  screen(nav(),t,el('p','Pick a game photo (optional)'),...imgs,b);
}
async function people(){
  const all=ok(await db.from('profiles').select('id,username,creator,avatar').eq('banned',false).order('creator',{ascending:false}).order('username').limit(200));
  const i=el('input');i.placeholder='Search players';i.style.width='100%';
  const box=el('div');
  const draw=()=>box.replaceChildren(...all.filter(u=>u.username.includes(i.value.toLowerCase())).map(u=>row(el('button',tag(u),()=>profile(u.id)),face(u.avatar))));
  i.oninput=draw;draw();screen(nav(),i,box);
}
async function profile(id){
  const u=ok(await db.from('profiles').select('username,creator,avatar').eq('id',id).single());
  const f=ok(await db.from('follows').select().or(`follower.eq.${id},followed.eq.${id}`));
  const following=f.some(x=>x.follower===me&&x.followed===id);
  const followers=f.filter(x=>x.followed===id).map(x=>x.follower),followed=f.filter(x=>x.follower===id).map(x=>x.followed);
  const info=row(el('button',followers.length+' followers',()=>followList(id,'Followers',followers)),el('button',followed.length+' following',()=>followList(id,'Following',followed)));
  const bar=id===me?[el('button','⚙️ Edit account',()=>editAccount(u))]:[row(
    el('button',following?'Unfollow':'Follow',async()=>{ok(following?await db.from('follows').delete().eq('follower',me).eq('followed',id):await db.from('follows').insert({follower:me,followed:id}));profile(id)}),
    el('button','Chat request',async()=>{ok(await db.from('friends').insert({a:me,b:id}));alert('Request sent')}))];
  if(users_me.creator&&id!==me&&!u.creator){
    const ban=days=>async()=>{ok(await db.rpc('admin_ban',{target:id,days}));alert(days?'Banned for '+days+' day(s)':'Unbanned')};
    bar.push(row(el('button','Ban 1 day',ban(1)),el('button','Ban 7 days',ban(7)),el('button','Unban',ban(0))),
      el('button','🗑️ Delete this account',()=>popup('Delete '+u.username+'’s account for good?',['Cancel'],['Delete',async()=>{ok(await db.rpc('admin_delete',{target:id}));people()},'#c62828'])));
  }
  await feed(id);
  app.children[0].after(face(u.avatar,72),el('h3',tag(u)),info,...bar);
}
let users_me={};

async function followList(id,title,ids){
  const list=ids.length?ok(await db.from('profiles').select('id,username,creator,avatar').in('id',ids.slice(0,200)).eq('banned',false).order('username')):[];
  screen(el('button','‹ Back',()=>profile(id)),el('h3',title),...(list.length?list.map(u=>row(el('button',tag(u),()=>profile(u.id)),face(u.avatar))):[el('p','No one yet.')]));
}

function face(a,size=36){
  const d=el('div');d.style.cssText=`flex:none;width:${size}px;height:${size}px;font-size:${size*.7}px;line-height:${size}px;text-align:center;border-radius:50%;overflow:hidden`;
  if(a&&a.startsWith('data:image/jpeg;base64,')){const g=el('img');g.src=a;g.style.cssText='width:100%;height:100%;object-fit:cover';d.append(g)}
  else d.textContent=a||'🙂';
  return d;
}
function editAccount(u){
  let avatar=u.avatar;
  const name=el('input');name.value=u.username;name.maxLength=20;name.style.width='100%';
  const preview=el('div'),show=()=>preview.replaceChildren(face(avatar,80));show();
  const emojis=el('div');
  for(const e of ['🙂','😎','🤖','👻','🐱','🐶','🦊','🐼','🐸','🔥','⚡','💎','⛏️','🗡️','🌳','🎮'])emojis.append(el('button',e,()=>{avatar=e;show()}));
  const photos=PhoneBridge.photos?JSON.parse(PhoneBridge.photos()):[];
  const grid=photos.map(n=>{const g=el('img');g.src='data:image/jpeg;base64,'+PhoneBridge.photo(n);g.style.cssText='width:31%;margin:1%';
    g.onclick=()=>{const c=el('canvas'),s=Math.min(g.naturalWidth,g.naturalHeight);c.width=c.height=96;
      c.getContext('2d').drawImage(g,(g.naturalWidth-s)/2,(g.naturalHeight-s)/2,s,s,0,0,96,96);avatar=c.toDataURL('image/jpeg',.7);show();scrollTo(0,0)};return g});
  const save=el('button','Save',async()=>{ok(await db.from('profiles').update({username:name.value.trim().toLowerCase(),avatar}).eq('id',me));profile(me)});
  const del=el('button','Delete account',()=>popup('Delete your account? Your posts, chats and photos will be removed. This cannot be undone.',['Cancel'],['Delete',deleteAccount,'#c62828']));
  save.style.width=del.style.width='100%';del.style.background='#c62828';
  screen(nav(),preview,el('p','Username'),name,el('p','Emoji'),emojis,el('p','Or a game photo'),...grid,save,del);
}
async function deleteAccount(){
  const files=(await db.storage.from('photos').list(me,{limit:1000})).data||[];
  if(files.length)ok(await db.storage.from('photos').remove(files.map(f=>me+'/'+f.name)));
  ok(await db.rpc('delete_me'));
  await db.auth.signOut({scope:'local'});location.reload();
}
