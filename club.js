'use strict';
const $ = id => document.getElementById(id);
let clubPlayers=[], news=[], db=null, admin=false, playerEdit=null, newsEdit=null, currentUser=null;
const norm = s => String(s||'').normalize('NFC').trim().replace(/\s+/g,' ').toLocaleLowerCase('uk');
const el = (tag,cls,text) => { const a=document.createElement(tag); if(cls)a.className=cls; if(text!==undefined)a.textContent=text; return a; };
function notice(id,message,error=false){$(id).textContent=message;$(id).classList.toggle('error',error);}
function photoURL(p){return db&&p?.photo_path?db.storage.from('player-photos').getPublicUrl(p.photo_path).data.publicUrl:null;}
function route(){
 const page=location.hash.slice(1);const allowed=['home','lineup','news','achievements','login','signup','account','admin'];
 let active=allowed.includes(page)?page:'home';
 if(active==='admin'&&!admin)active=currentUser?'account':'login';
 if(active==='account'&&!currentUser)active='login';
 if(currentUser&&['login','signup'].includes(active))active=admin?'admin':'account';
 for(const id of allowed)$(id).hidden=id!==active;
 for(const id of ['lineup','news','achievements']){
  const link=$('nav-'+id);
  if(active===id)link.setAttribute('aria-current','page');
  else link.removeAttribute('aria-current');
 }
 const titles={home:'Teremok FC',lineup:'Склад — Teremok FC',news:'Новини — Teremok FC',achievements:'Досягнення — Teremok FC',login:'Вхід — Teremok FC',signup:'Реєстрація — Teremok FC',account:'Акаунт — Teremok FC',admin:'Адмінка — Teremok FC'};
 document.title=titles[active];window.scrollTo(0,0);
}
function setAdmin(value){
 admin=value;
 $('login-link').textContent=admin?'Адмінка':currentUser?'Мій акаунт':'Log in';
 $('login-link').href=admin?'#admin':currentUser?'#account':'#login';
 $('signup-link').hidden=!!currentUser;$('header-signout').hidden=!currentUser;$('signout').hidden=!admin;
 $('account-email').textContent=currentUser?.email||'';$('account-role').textContent=admin?'Адміністратор':'Користувач клубу';
 $('account-admin').hidden=!admin;
 if(!admin){resetPlayer();resetNews();$('grant-form').reset();notice('grant-status','');}
 updateImportButton();route();
}
async function refreshAccount(){
 const result=await db.auth.getUser();
 currentUser=result.error?null:result.data.user;
 const yes=currentUser ? await verifyAdmin() : false;
 setAdmin(yes);
}
async function verifyAdmin(){
 if(!db)return false;
 const {data:{user},error}=await db.auth.getUser();
 if(error||!user)return false;
 const result=await db.rpc('is_club_admin');
 return !result.error&&result.data===true;
}
function publicationURL(path){return db.storage.from('publication-photos').getPublicUrl(path).data.publicUrl;}
function publicationDate(n){return n.event_date||n.created_at?.slice(0,10)||'';}
function renderNews(){
 for (const category of ['news','achievements']){
  const list=$(category+'-list');list.replaceChildren();
  const rows=news.filter(n=>(n.category||'news')===category);
  $(category+'-empty').hidden=rows.length>0;list.hidden=rows.length===0;
  for(const n of rows){
   const article=el('article','news-card'), date=el('time','',publicationDate(n).split('-').reverse().join('.'));
   date.dateTime=publicationDate(n);
   article.append(date,el('h3','',n.title));
   const body=el('div','publication-body');body.append(el('p','news-text',n.body));
   if(n.photo_paths?.length&&db){
    body.classList.add('has-photos');const images=el('div','publication-images');
    n.photo_paths.forEach((path,i)=>{
     const a=el('a');a.href=publicationURL(path);a.target='_blank';a.rel='noopener noreferrer';
     const img=el('img');img.src=a.href;img.alt='Фото події '+(i+1);img.loading='lazy';a.append(img);images.append(a);
    });
    body.append(images);
   }
   article.append(body);list.append(article);
  }
 }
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
 for(const n of news){const entry=el('div','admin-entry');const summary=el('div','entry-info');const info=el('div');info.append(el('strong','',n.title),el('small','',(n.category==='achievements'?'Досягнення':'Новини')+' · '+publicationDate(n).split('-').reverse().join('.')));summary.append(info);entry.append(summary);const actions=el('div','entry-actions');const edit=el('button','secondary','Змінити');edit.onclick=()=>editNews(n);const del=el('button','secondary danger','Видалити');del.onclick=()=>removeNews(n,del);actions.append(edit,del);entry.append(actions);$('admin-news').append(entry);}
}
async function loadPublic(){
 if(!db)return;
 const [p,n]=await Promise.all([db.from('players').select('id,name,nickname,position,shirt_number,bio,photo_path,created_at').order('name'),db.from('club_news').select('id,title,body,category,event_date,photo_paths,created_at').order('event_date',{ascending:false,nullsFirst:false}).order('created_at',{ascending:false})]);
 if(!p.error){clubPlayers=p.data||[];notice('lineup-status','');draft.setDatabase(clubPlayers.map(p=>({id:p.id,name:p.name,photo:photoURL(p)})));}else notice('lineup-status','Не вдалося завантажити базу гравців.',true);
 if(!n.error){news=(n.data||[]).sort((a,b)=>publicationDate(b).localeCompare(publicationDate(a)));renderNews();for(const category of ['news','achievements'])notice(category+'-status','');}else for(const category of ['news','achievements'])notice(category+'-status','Не вдалося завантажити публікації.',true);
 renderAdmin();
 if(p.error||n.error)throw new Error('Не вдалося оновити дані.');
}
function resetPlayer(){playerEdit=null;$('player-form').reset();$('player-form-title').textContent='Додати гравця';$('player-cancel').hidden=true;$('player-photo-note').textContent='JPEG, PNG або WebP, до 2 МБ.';}
function editPlayer(p){playerEdit=p;$('player-name').value=p.name;$('player-nickname').value=p.nickname||'';$('player-position').value=p.position||'';$('player-number').value=p.shirt_number??'';$('player-bio').value=p.bio||'';$('player-photo').value='';$('player-form-title').textContent='Змінити гравця';$('player-cancel').hidden=false;$('player-photo-note').textContent='Залиш порожнім, щоб зберегти поточне фото.';$('player-name').focus();}
function today(){const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');}
function resetNews(){
 newsEdit=null;$('news-form').reset();$('news-date').value=today();$('news-form-title').textContent='Додати публікацію';$('news-cancel').hidden=true;$('news-remove-label').hidden=true;
 $('news-photo-note').textContent='До 4 фото JPEG, PNG або WebP, до 5 МБ кожне. Публікуй лише дозволені зображення.';
}
function editNews(n){
 newsEdit=n;$('news-category').value=n.category||'news';$('news-date').value=publicationDate(n)||today();$('news-title').value=n.title;$('news-body').value=n.body;$('news-photos').value='';$('news-photos').dispatchEvent(new Event('change'));$('news-remove-photos').checked=false;
 $('news-form-title').textContent='Змінити публікацію';$('news-cancel').hidden=false;$('news-remove-label').hidden=!n.photo_paths?.length;
 $('news-photo-note').textContent='Поточних фото: '+(n.photo_paths?.length||0)+'. Нові файли замінять усі поточні; залиш поле порожнім, щоб їх зберегти.';$('news-title').focus();
}
async function deletePublicationPhotos(paths){
 if(paths?.length){const r=await db.storage.from('publication-photos').remove(paths);if(r.error)console.warn('Publication photo cleanup failed',r.error.message);}
}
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
 e.preventDefault();const btn=$('news-save');btn.disabled=true;const uploaded=[];let committed=false;
 try{
  await allowedWrite();const existing=newsEdit,files=Array.from($('news-photos').files);
  const payload={category:$('news-category').value,event_date:$('news-date').value,title:$('news-title').value.trim(),body:$('news-body').value.trim(),photo_paths:existing?.photo_paths||[]};
  if(!payload.title||!payload.body||!payload.event_date)throw new Error('Заповни дату, заголовок і опис.');
  if(files.length>4||files.some(f=>!fileExt[f.type]||f.size>5242880))throw new Error('До 4 фото JPEG, PNG або WebP, до 5 МБ кожне.');
  if(files.length){
   for(const f of files){const path=crypto.randomUUID()+'.'+fileExt[f.type];const r=await db.storage.from('publication-photos').upload(path,f,{contentType:f.type,upsert:false});if(r.error)throw r.error;uploaded.push(path);}
   payload.photo_paths=uploaded;
  }else if($('news-remove-photos').checked)payload.photo_paths=[];
  const q=existing?db.from('club_news').update(payload).eq('id',existing.id):db.from('club_news').insert(payload);
  const r=await q.select('id').single();if(r.error)throw r.error;committed=true;
  await deletePublicationPhotos((existing?.photo_paths||[]).filter(path=>!payload.photo_paths.includes(path)));
  resetNews();notice('news-admin-status','Публікацію збережено.');try{await loadPublic()}catch{notice('news-admin-status','Збережено, але список не оновився.',true);}
 }catch(err){if(!committed)await deletePublicationPhotos(uploaded);notice('news-admin-status',err.message||'Помилка збереження.',true)}finally{btn.disabled=false;}
};
async function removePlayer(p,button){
 if(!confirm('Видалити гравця '+p.name+'?'))return;button.disabled=true;
 try{await allowedWrite();const r=await db.from('players').delete().eq('id',p.id).select('id').single();if(r.error)throw r.error;await deletePhoto(p.photo_path);if(playerEdit?.id===p.id)resetPlayer();await loadPublic();notice('player-status','Гравця видалено.');}catch(err){notice('player-status',err.message,true)}finally{button.disabled=false;}
}
async function removeNews(n,button){
 if(!confirm('Видалити цю публікацію?'))return;button.disabled=true;
 try{await allowedWrite();const r=await db.from('club_news').delete().eq('id',n.id).select('id').single();if(r.error)throw r.error;await deletePublicationPhotos(n.photo_paths);if(newsEdit?.id===n.id)resetNews();await loadPublic();notice('news-admin-status','Публікацію видалено.');}catch(err){notice('news-admin-status',err.message,true)}finally{button.disabled=false;}
}
$('login-form').onsubmit=async e=>{
 e.preventDefault();if(!db)return;const btn=$('login-submit');btn.disabled=true;notice('login-status','Перевіряємо доступ…');
 try{const r=await db.auth.signInWithPassword({email:$('login-email').value.trim(),password:$('login-password').value});$('login-password').value='';if(r.error)throw new Error('Неправильна пошта або пароль.');
 await refreshAccount();if(!currentUser)throw new Error('Не вдалося перевірити акаунт.');notice('login-status','');location.hash=admin?'#admin':'#account';try{await loadPublic()}catch{}
 }catch(err){notice('login-status',err.message||'Не вдалося увійти.',true)}finally{btn.disabled=false;}
};
$('signup-form').onsubmit=async e=>{
 e.preventDefault();if(!db)return;const btn=$('signup-submit');btn.disabled=true;
 try{
  const email=$('signup-email').value.trim(),password=$('signup-password').value;
  if(password.length<8||password!==$('signup-confirm').value)throw new Error('Паролі мають збігатися та містити щонайменше 8 символів.');
  const r=await db.auth.signUp({email,password,options:{emailRedirectTo:location.origin+location.pathname}});
  if(r.error)throw r.error;
  $('signup-password').value='';$('signup-confirm').value='';
  if(r.data.session){await refreshAccount();location.hash=admin?'#admin':'#account';}
  else notice('signup-status','Якщо реєстрація доступна, на пошту надійде лист. Підтвердь адресу, а потім увійди.');
 }catch(err){notice('signup-status',err.message||'Не вдалося зареєструватися.',true)}finally{btn.disabled=false;}
};
$('grant-form').onsubmit=async e=>{
 e.preventDefault();
 const email=$('grant-email').value.trim();
 if(!email||!confirm('Надати '+email+' повні права адміністратора клубу?'))return;
 const btn=$('grant-submit');btn.disabled=true;
 try{await allowedWrite();const r=await db.rpc('grant_club_admin',{target_email:email});if(r.error||r.data!==true)throw r.error||new Error('Не вдалося надати права.');
 $('grant-form').reset();notice('grant-status','Права надано. Користувач побачить адмінпанель після повторного входу або оновлення сторінки.');
 }catch(err){notice('grant-status',err.message||'Не вдалося надати права.',true)}finally{btn.disabled=false;}
};
async function signOut(){
 if(db){const r=await db.auth.signOut();if(r.error){alert('Не вдалося вийти. Спробуй ще раз.');return;}}
 currentUser=null;setAdmin(false);location.hash='#home';
}
$('signout').onclick=signOut;$('header-signout').onclick=signOut;
async function start(){
 route();renderNews();resetNews();const cfg=window.TEREMOK_CONFIG||{};
 if(!cfg.url||!cfg.publishableKey){$('login-submit').disabled=true;notice('login-status','База даних ще не підключена. Вхід стане доступним після налаштування.');notice('news-status','База новин ще не підключена.');notice('achievements-status','База ще не підключена.');notice('signup-status','База даних ще не підключена.');return;}
 if(!window.supabase?.createClient){
  await new Promise(resolve=>{
   const sdk=document.createElement('script');
   sdk.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/dist/umd/supabase.js';
   sdk.onload=sdk.onerror=resolve;
   document.head.append(sdk);
  });
 }
 if(!window.supabase?.createClient){
  for(const id of ['login-status','signup-status','lineup-status','news-status','achievements-status']) notice(id,'Не вдалося завантажити Supabase. Онови сторінку.',true);
  return;
 }
 try{
 db=window.supabase.createClient(cfg.url,cfg.publishableKey);
 $('login-submit').disabled=false;$('signup-submit').disabled=false;
 db.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT'){currentUser=null;setAdmin(false);}});
 try{await loadPublic()}catch{}
 await refreshAccount();
 }catch(err){$('login-submit').disabled=true;$('signup-submit').disabled=true;notice('login-status','Не вдалося підключити базу.',true);notice('signup-status','Не вдалося підключити базу.',true);}
}
window.addEventListener('hashchange',route);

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

start();
