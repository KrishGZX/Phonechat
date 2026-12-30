const tag=p=>p.username+(p.creator?' 👑 Creator':'');
const nav=()=>row(el('button','🏠 Feed',()=>feed()),el('button','👥 People',people),el('button','💬 Chats',home),el('button','➕',newPost));
const card=(...c)=>{const d=el('div',0,0,'m');d.style.margin='8px 0';d.append(...c);return d};
async function photo(path){const u=await db.storage.from('photos').createSignedUrl(path,3600),g=el('img');if(u.data)g.src=u.data.signedUrl;return g}
async function feed(author){
  let q=db.from('posts').select('*,p:profiles!posts_author_fkey(username,creator),likes(uid),comments(count)').order('id',{ascending:false}).limit(20);
  if(author)q=q.eq('author',author);
  const posts=ok(await q);
  const cards=await Promise.all(posts.map(async x=>{
    let liked=x.likes.some(l=>l.uid===me),count=x.likes.length;
    const like=el('button','',async()=>{like.disabled=true;
      ok(liked?await db.from('likes').delete().eq('post',x.id).eq('uid',me):await db.from('likes').insert({post:x.id,uid:me}));
      liked=!liked;count+=liked?1:-1;draw();like.disabled=false});
    const draw=()=>like.textContent=(liked?'❤️ ':'🤍 ')+count;draw();
    const who=el('b',tag(x.p),()=>profile(x.author)),c=card(who);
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
  const list=ok(await db.from('comments').select('*,p:profiles!comments_author_fkey(username,creator)').eq('post',id).order('id'));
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
  const all=ok(await db.from('profiles').select('id,username,creator').eq('banned',false).order('creator',{ascending:false}).order('username').limit(200));
  const i=el('input');i.placeholder='Search players';i.style.width='100%';
  const box=el('div');
  const draw=()=>box.replaceChildren(...all.filter(u=>u.username.includes(i.value.toLowerCase())).map(u=>row(el('button',tag(u),()=>profile(u.id)))));
  i.oninput=draw;draw();screen(nav(),i,box);
}
async function profile(id){
  const u=ok(await db.from('profiles').select('username,creator').eq('id',id).single());
  const f=ok(await db.from('follows').select().or(`follower.eq.${id},followed.eq.${id}`));
  const following=f.some(x=>x.follower===me&&x.followed===id);
  const info=el('p',f.filter(x=>x.followed===id).length+' followers · '+f.filter(x=>x.follower===id).length+' following');
  const bar=id===me?[]:[row(
    el('button',following?'Unfollow':'Follow',async()=>{ok(following?await db.from('follows').delete().eq('follower',me).eq('followed',id):await db.from('follows').insert({follower:me,followed:id}));profile(id)}),
    el('button','Chat request',async()=>{ok(await db.from('friends').insert({a:me,b:id}));alert('Request sent')}))];
  await feed(id);
  app.children[0].after(el('h3',tag(u)),info,...bar);
}
let users_me={};
