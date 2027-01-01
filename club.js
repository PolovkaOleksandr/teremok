'use strict';
const $ = id => document.getElementById(id);
const positions = [['GK',50,88],['LCB',23,72],['CB',50,72],['RCB',77,72],['LM',23,48],['CM',50,48],['RM',77,48],['LS',35,23],['RS',65,23]];
let names = {};
try { const v=JSON.parse(localStorage.getItem('teremok-332-9')); if(v && typeof v==='object') names=v; } catch {}
let clubPlayers=[], news=[], db=null, admin=false, playerEdit=null, newsEdit=null;
const norm = s => String(s||'').normalize('NFC').trim().replace(/\s+/g,' ').toLocaleLowerCase('uk');
const el = (tag,cls,text) => { const a=document.createElement(tag); if(cls)a.className=cls; if(text!==undefined)a.textContent=text; return a; };
function notice(id,message,error=false){$(id).textContent=message;$(id).classList.toggle('error',error);}
function save(){try{localStorage.setItem('teremok-332-9',JSON.stringify(names))}catch{}}
function matchPlayer(name){const key=norm(name);if(!key)return null;const exact=clubPlayers.filter(p=>norm(p.name)===key);if(exact.length===1)return exact[0];if(exact.length>1)return null;const alias=clubPlayers.filter(p=>p.nickname&&norm(p.nickname)===key);if(alias.length===1)return alias[0];if(alias.length>1)return null;const variants=clubPlayers.filter(p=>{const parts=norm(p.name).split(' ');return parts.slice().reverse().join(' ')===key||parts.includes(key)});return variants.length===1?variants[0]:null;}
function photoURL(p){return db&&p?.photo_path?db.storage.from('player-photos').getPublicUrl(p.photo_path).data.publicUrl:null;}
function draw(){
  $('players').replaceChildren();let count=0;
  for(const [p,x,y] of positions){
    const n=String(names[p]||'').trim();if(n)count++;
    const player=el('div','player');player.style.left=x+'%';player.style.top=y+'%';
    const dot=el('span','dot',p), record=matchPlayer(n), url=photoURL(record);
    if(url){const img=el('img','pitch-photo');img.src=url;img.alt='';img.addEventListener('error',()=>img.replaceWith(dot),{once:true});player.append(img);}else player.append(dot);
    if(n)player.append(el('span','name',record?.name||n));$('players').append(player);
  }
  $('count').textContent=count+' / 9 ГРАВЦІВ';
}
function inputs(){
  $('roster').replaceChildren();
  for(const [p] of positions){
    const row=el('label'),tag=el('b','',p),input=el('input');
    input.placeholder='Ім’я гравця';input.maxLength=80;input.setAttribute('list','player-options');input.value=names[p]||'';
    input.addEventListener('input',()=>{names[p]=input.value;save();draw()});row.append(tag,input);$('roster').append(row);
  }draw();
}
function suggestions(){
  $('player-options').replaceChildren();
  for(const p of clubPlayers){const option=el('option');option.value=p.name;if(p.nickname)option.label=p.nickname;$('player-options').append(option);}
}
$('clear').onclick=()=>{names={};save();inputs()};
function toggle(closed){$('editor').hidden=closed;$('reopen').hidden=!closed;$('workspace').classList.toggle('closed',closed);(closed?$('reopen'):$('close')).focus();}
$('close').onclick=()=>toggle(true);$('reopen').onclick=()=>toggle(false);
function route(){
 const page=location.hash.slice(1);const allowed=['home','lineup','news','achievements','login','admin'];
 let active=allowed.includes(page)?page:'home';
 if(active==='admin'&&!admin)active='login';
 for(const id of allowed)$(id).hidden=id!==active;
 const titles={home:'Teremok FC',lineup:'Склад — Teremok FC',news:'Новини — Teremok FC',achievements:'Досягнення — Teremok FC',login:'Вхід — Teremok FC',admin:'Адмінка — Teremok FC'};
 document.title=titles[active];window.scrollTo(0,0);
}
function setAdmin(value){
 admin=value;$('login-link').textContent=admin?'Адмінка':'Log in';$('login-link').href=admin?'#admin':'#login';$('signout').hidden=!admin;
 if(!admin){resetPlayer();resetNews();}
 route();
}
async function verifyAdmin(){
 if(!db)return false;
 const {data:{user},error}=await db.auth.getUser();
 if(error||!user)return false;
 const result=await db.rpc('is_club_admin');
 return !result.error&&result.data===true;
}
function renderNews(){
 const list=$('news-list');list.replaceChildren();
 $('news-empty').hidden=news.length>0;list.hidden=news.length===0;
 if(!news.length)return;
 for(const n of news){const article=el('article','news-card');article.append(el('time','',new Date(n.created_at).toLocaleDateString('uk-UA')),el('h3','',n.title),el('p','news-text',n.body));list.append(article);}
}
function renderAdmin(){
 $('admin-players').replaceChildren();$('admin-news').replaceChildren();
 for(const p of clubPlayers){
  const entry=el('div','admin-entry');const info=el('div','entry-info');const url=photoURL(p);
  if(url){const img=el('img','avatar');img.src=url;img.alt='';info.append(img);}
  const txt=el('div');txt.append(el('strong','',p.name),el('small','',[p.nickname,p.position,p.shirt_number?'№'+p.shirt_number:''].filter(Boolean).join(' · ')));info.append(txt);entry.append(info);
  const actions=el('div','entry-actions');const edit=el('button','secondary','Змінити');edit.type='button';edit.onclick=()=>editPlayer(p);
  const del=el('button','secondary danger','Видалити');del.type='button';del.onclick=()=>removePlayer(p,del);actions.append(edit,del);entry.append(actions);$('admin-players').append(entry);
 }
 for(const n of news){const entry=el('div','admin-entry');entry.append(el('strong','',n.title));const actions=el('div','entry-actions');const edit=el('button','secondary','Змінити');edit.onclick=()=>editNews(n);const del=el('button','secondary danger','Видалити');del.onclick=()=>removeNews(n,del);actions.append(edit,del);entry.append(actions);$('admin-news').append(entry);}
}
async function loadPublic(){
 if(!db)return;
 const [p,n]=await Promise.all([db.from('players').select('id,name,nickname,position,shirt_number,bio,photo_path,created_at').order('name'),db.from('club_news').select('id,title,body,created_at').order('created_at',{ascending:false})]);
 if(!p.error){clubPlayers=p.data||[];suggestions();draw();notice('lineup-status','');}else notice('lineup-status','Не вдалося завантажити базу гравців.',true);
 if(!n.error){news=n.data||[];renderNews();notice('news-status','');}else notice('news-status','Не вдалося завантажити новини.',true);
 renderAdmin();
 if(p.error||n.error)throw new Error('Не вдалося оновити дані.');
}
function resetPlayer(){playerEdit=null;$('player-form').reset();$('player-form-title').textContent='Додати гравця';$('player-cancel').hidden=true;$('player-photo-note').textContent='JPEG, PNG або WebP, до 2 МБ.';}
function editPlayer(p){playerEdit=p;$('player-name').value=p.name;$('player-nickname').value=p.nickname||'';$('player-position').value=p.position||'';$('player-number').value=p.shirt_number??'';$('player-bio').value=p.bio||'';$('player-photo').value='';$('player-form-title').textContent='Змінити гравця';$('player-cancel').hidden=false;$('player-photo-note').textContent='Залиш порожнім, щоб зберегти поточне фото.';$('player-name').focus();}
function resetNews(){newsEdit=null;$('news-form').reset();$('news-form-title').textContent='Додати новину';$('news-cancel').hidden=true;}
function editNews(n){newsEdit=n;$('news-title').value=n.title;$('news-body').value=n.body;$('news-form-title').textContent='Змінити новину';$('news-cancel').hidden=false;$('news-title').focus();}
async function allowedWrite(){if(!admin||!await verifyAdmin()){setAdmin(false);throw new Error('Немає прав адміністратора. Увійди повторно.');}}
const fileExt={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
async function deletePhoto(path){if(path){const r=await db.storage.from('player-photos').remove([path]);if(r.error)console.warn('Photo cleanup failed',r.error.message);}}
$('player-cancel').onclick=resetPlayer;$('news-cancel').onclick=resetNews;
$('player-form').onsubmit=async e=>{
 e.preventDefault();const btn=$('player-save');btn.disabled=true;let uploaded=null;let committed=false;
 try{
  await allowedWrite();const existing=playerEdit;const file=$('player-photo').files[0];const name=$('player-name').value.trim().replace(/\s+/g,' ');if(!name)throw new Error('Введи ім’я.');
  const payload={name,nickname:$('player-nickname').value.trim(),position:$('player-position').value.trim(),shirt_number:$('player-number').value?Number($('player-number').value):null,bio:$('player-bio').value.trim(),photo_path:existing?.photo_path||null};
  if(file){if(!fileExt[file.type]||file.size>2097152)throw new Error('Вибери JPEG, PNG або WebP до 2 МБ.');uploaded=crypto.randomUUID()+'.'+fileExt[file.type];const r=await db.storage.from('player-photos').upload(uploaded,file,{contentType:file.type,upsert:false});if(r.error){uploaded=null;throw r.error;}payload.photo_path=uploaded;}
  const query=existing?db.from('players').update(payload).eq('id',existing.id):db.from('players').insert(payload);
  const r=await query.select('id').single();if(r.error)throw r.error;committed=true;
  if(uploaded&&existing?.photo_path)await deletePhoto(existing.photo_path);
  resetPlayer();notice('player-status','Гравця збережено.');try{await loadPublic()}catch{notice('player-status','Збережено, але список не оновився. Перезавантаж сторінку.',true);}
 }catch(err){if(uploaded&&!committed)await deletePhoto(uploaded);notice('player-status',err.message||'Не вдалося зберегти.',true)}finally{btn.disabled=false;}
};
$('news-form').onsubmit=async e=>{
 e.preventDefault();const btn=$('news-save');btn.disabled=true;
 try{await allowedWrite();const payload={title:$('news-title').value.trim(),body:$('news-body').value.trim()};if(!payload.title||!payload.body)throw new Error('Заповни обидва поля.');
 const q=newsEdit?db.from('club_news').update(payload).eq('id',newsEdit.id):db.from('club_news').insert(payload);
 const r=await q.select('id').single();if(r.error)throw r.error;resetNews();notice('news-admin-status','Новину збережено.');try{await loadPublic()}catch{notice('news-admin-status','Збережено, але список не оновився.',true);}
 }catch(err){notice('news-admin-status',err.message||'Помилка збереження.',true)}finally{btn.disabled=false;}
};
async function removePlayer(p,button){
 if(!confirm('Видалити гравця '+p.name+'?'))return;button.disabled=true;
 try{await allowedWrite();const r=await db.from('players').delete().eq('id',p.id).select('id').single();if(r.error)throw r.error;await deletePhoto(p.photo_path);if(playerEdit?.id===p.id)resetPlayer();await loadPublic();notice('player-status','Гравця видалено.');}catch(err){notice('player-status',err.message,true)}finally{button.disabled=false;}
}
async function removeNews(n,button){
 if(!confirm('Видалити цю новину?'))return;button.disabled=true;
 try{await allowedWrite();const r=await db.from('club_news').delete().eq('id',n.id).select('id').single();if(r.error)throw r.error;if(newsEdit?.id===n.id)resetNews();await loadPublic();notice('news-admin-status','Новину видалено.');}catch(err){notice('news-admin-status',err.message,true)}finally{button.disabled=false;}
}
$('login-form').onsubmit=async e=>{
 e.preventDefault();if(!db)return;const btn=$('login-submit');btn.disabled=true;notice('login-status','Перевіряємо доступ…');
 try{const r=await db.auth.signInWithPassword({email:$('login-email').value.trim(),password:$('login-password').value});$('login-password').value='';if(r.error)throw new Error('Неправильна пошта або пароль.');
 const yes=await verifyAdmin();if(!yes){await db.auth.signOut();throw new Error('Цей акаунт не має прав адміністратора.');}setAdmin(true);notice('login-status','');location.hash='#admin';try{await loadPublic()}catch{}
 }catch(err){notice('login-status',err.message||'Не вдалося увійти.',true)}finally{btn.disabled=false;}
};
$('signout').onclick=async()=>{if(db){const r=await db.auth.signOut();if(r.error){notice('player-status','Не вдалося вийти. Спробуй ще раз.',true);return;}}setAdmin(false);location.hash='#home';};
async function start(){
 inputs();route();renderNews();const cfg=window.TEREMOK_CONFIG||{};
 if(!cfg.url||!cfg.publishableKey){$('login-submit').disabled=true;notice('login-status','База даних ще не підключена. Вхід стане доступним після налаштування.');notice('news-status','База новин ще не підключена.');notice('lineup-status','Фото з бази стануть доступними після її підключення.');return;}
 if(!window.supabase?.createClient){$('login-submit').disabled=true;notice('login-status','Не вдалося завантажити сервіс входу.',true);return;}
 try{
 db=window.supabase.createClient(cfg.url,cfg.publishableKey);
 db.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT')setAdmin(false);});
 try{await loadPublic()}catch{}
 if(await verifyAdmin())setAdmin(true);
 }catch(err){$('login-submit').disabled=true;notice('login-status','Не вдалося підключити базу.',true);}
}
window.addEventListener('hashchange',route);start();

/* Batch import: private local JSON, only uploaded when an administrator confirms. */
let importRows=[];
const importFile=$('import-file'), importButton=$('import-submit'), importConsent=$('import-consent');
function updateImportButton(){importButton.disabled=!admin||!importRows.length||!importConsent.checked;}
function parseImportPhoto(photo){
 if(typeof photo!=='string'||!photo.startsWith('data:image/webp;base64,'))throw new Error('Непідтримуваний формат фото.');
 const raw=atob(photo.slice('data:image/webp;base64,'.length));if(raw.length>2097152||raw.length<12||raw.slice(0,4)!=='RIFF'||raw.slice(8,12)!=='WEBP')throw new Error('Фото має бути WebP до 2 МБ.');
 return new Blob([Uint8Array.from(raw,c=>c.charCodeAt(0))],{type:'image/webp'});
}
importFile.addEventListener('change',async()=>{
 importRows=[];$('import-preview').replaceChildren();notice('import-status','');updateImportButton();
 const file=importFile.files[0];if(!file)return;
 try{
  if(file.size>20*1024*1024)throw new Error('Файл імпорту має бути до 20 МБ.');
  const data=JSON.parse(await file.text());if(data.format!=='teremok-players-v1'||!Array.isArray(data.players)||!data.players.length||data.players.length>200)throw new Error('Некоректний файл імпорту.');
  const seen=new Set();const rows=[];
  for(const p of data.players){
   const name=typeof p.name==='string'?p.name.trim().replace(/\s+/g,' '):'';if(!name||name.length>80||seen.has(norm(name)))throw new Error('Некоректне або повторне ім’я.');
   seen.add(norm(name));rows.push({name,photo:parseImportPhoto(p.photo)});
  }
  importRows=rows;
  for(const row of rows){const li=el('li','',row.name);$('import-preview').append(li);}
  notice('import-status','Готово до імпорту: '+rows.length+' гравців. Повторні імена пропускаються.');
 }catch(e){notice('import-status',e.message||'Помилка файлу.',true);}
 updateImportButton();
});
importConsent.addEventListener('change',updateImportButton);
$('import-form').onsubmit=async e=>{
 e.preventDefault();if(!importConsent.checked||!importRows.length)return;
 importButton.disabled=true;importFile.disabled=true;importConsent.disabled=true;
 let inserted=0,skipped=0;const failures=[];
 try{
  await allowedWrite();
  const existing=await db.from('players').select('name');if(existing.error)throw existing.error;
  const known=new Set((existing.data||[]).map(p=>norm(p.name)));
  for(const [index,row] of importRows.entries()){
   notice('import-status','Імпорт '+(index+1)+' / '+importRows.length+'…');
   if(known.has(norm(row.name))){skipped++;continue;}
   let path=null;
   try{
    path=crypto.randomUUID()+'.webp';
    const uploaded=await db.storage.from('player-photos').upload(path,row.photo,{contentType:'image/webp',upsert:false});
    if(uploaded.error){path=null;throw uploaded.error;}
    const result=await db.from('players').insert({name:row.name,photo_path:path}).select('id').single();
    if(result.error)throw result.error;
    path=null;inserted++;known.add(norm(row.name));
   }catch(error){if(path)await deletePhoto(path);failures.push(row.name+': '+(error.message||'помилка'));}
  }
  try{await loadPublic()}catch{}
  notice('import-status','Додано: '+inserted+'. Пропущено наявних: '+skipped+'. Помилки: '+failures.length+(failures.length?' — '+failures.join('; '):''),failures.length>0);
 }catch(error){notice('import-status',error.message||'Не вдалося імпортувати.',true);}
 finally{importFile.disabled=false;importConsent.disabled=false;updateImportButton();}
};
