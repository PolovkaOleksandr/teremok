'use strict';

const draft = (() => {
  const by = id => document.getElementById(id);
  const make = (tag, css, value) => {
    const node = document.createElement(tag);
    if (css) node.className = css;
    if (value !== undefined) node.textContent = value;
    return node;
  };
  const teams = [
    {name:'LIONS', color:'#ff535f', banner:'lions'},
    {name:'EAGLES', color:'#ffd446', banner:'eagles'},
    {name:'PANTHERS', color:'#6399ff', banner:'panthers'}
  ];
  const slots = [
    ['LS',33,14,'Лівий нападник'], ['RS',67,14,'Правий нападник'],
    ['LM',18,38,'Лівий півзахисник'], ['CM',50,38,'Центральний півзахисник'],
    ['RM',82,38,'Правий півзахисник'], ['LCB',18,62,'Лівий захисник'],
    ['CB',50,62,'Центральний захисник'], ['RCB',82,62,'Правий захисник'],
    ['GK',50,86,'Воротар']
  ];
  const size = teams.length * slots.length;
  const teamOf = n => [0,1,2,2,1,0][n % 6];
  const key = 'teremok-draft-v1';
  const empty = () => Array(size).fill(null);
  const normalize = str => str.trim().replace(/\s+/g,' ').normalize('NFC').toLocaleLowerCase('uk').replace(/[’ʼ‘`]/g,"'").replace(/[‐‑–—]/g,'-');
  const pad = n => String(n + 1).padStart(2, '0');
  const full = p => [p.first,p.last].filter(Boolean).join(' ');
  const named = p => !!(p?.first || p?.last);
  const fromCard = p => {
    const [last,...rest] = p.name.trim().split(/\s+/);
    return {last:rest.length ? last : '', first:rest.length ? rest.join(' ') : last,
            photo:p.photo || '', id:p.id || null};
  };
  let database = [], databaseLoaded = false, people = empty(), picks = empty();
  let matchDate = '';
  let turn = 0, selected = null, finished = false, reviewing = false, custom = false, dragging = null;
  let removeTarget = null;
  const used = i => picks.some(p => p?.player === i);
  const count = () => picks.filter(Boolean).length;
  const missingCaptains = () => teams.filter((_,team)=>!picks.some((p,i)=>p?.captain===true && teamOf(i)===team));
  const captainsReady = () => missingCaptains().length===0;
  // A removed older pick leaves its own turn open for a replacement.
  const vacancy = () => picks.findIndex((p,i) => !p && i <= turn && teamOf(i) === teamOf(turn));
  function save() {
    try {
      localStorage.setItem(key, JSON.stringify({turn,finished,reviewing,custom,people,picks,matchDate}));
    } catch {
      by('lineup-status').textContent = 'Для збереження бракує місця. Склад діє до перезавантаження.';
    }
  }
  function restore() {
    try {
      const s = JSON.parse(localStorage.getItem(key));
      if (!s || !Array.isArray(s.picks) || s.picks.length !== size || !Array.isArray(s.people) ||
          s.people.length !== size || !Number.isInteger(s.turn) || s.turn < 0 || s.turn >= size) return;
      const ids = new Set(), occupied = new Set();
      for (const [i,p] of s.picks.entries()) {
        if (!p) continue;
        const fieldKey = teamOf(i) + '-' + p.slot;
        if (i>s.turn || !Number.isInteger(p.player) || p.player<0 || p.player>=size ||
            !Number.isInteger(p.slot) || !slots[p.slot] || ids.has(p.player) || occupied.has(fieldKey)) return;
        ids.add(p.player); occupied.add(fieldKey);
      }
      if (s.people.some(p => p && (typeof p.first !== 'string' || typeof p.last !== 'string' ||
          (p.photo && !/^(data:image\/webp;base64,|https:\/\/)/.test(p.photo))))) return;
      people=s.people; picks=s.picks; turn=s.turn; custom=!!s.custom;
      const captainTeams = new Set();
      picks.forEach((p,i)=>{if (!p) return; const team=teamOf(i); p.captain=p.captain===true && !captainTeams.has(team); if(p.captain) captainTeams.add(team);});
      finished=!!s.finished && count()===size && captainsReady();
      reviewing=!finished && count()===size && (!!s.reviewing || !!s.finished);
      matchDate=typeof s.matchDate==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s.matchDate) ? s.matchDate : '';
      // Old versions automatically copied the club directory into a new draft.
      // Keep existing match picks; otherwise discard that automatic roster only.
      if (!custom && !count()) people=empty();
      if (count()) custom=true;
    } catch { /* An unavailable browser store need not prevent a new draft. */ }
  }
  function person(i) {
    return named(people[i]) ? people[i] : {first:'Гравець',last:'№' + pad(i)};
  }
  // One viewport-level preview retains the whole player poster and never clips at a pitch edge.
  const photoPreview=by('player-photo-preview');
  const fieldPreview=make('img','field-photo-preview');
  fieldPreview.alt='';fieldPreview.draggable=false;fieldPreview.hidden=true;
  fieldPreview.setAttribute('aria-hidden','true');
  let photoTimer, previewOwner=null;
  function hidePhotoPreview(owner) {
    if (owner && owner!==previewOwner) return;
    clearTimeout(photoTimer);
    previewOwner=null;
    photoPreview.hidden=true;
    fieldPreview.hidden=true;
    by('active-field').classList.remove('previewing');
  }
  function showPhotoPreview(owner,img,inRoster=false) {
    if (previewOwner!==owner || !owner.isConnected || dragging!==null || !img.naturalWidth || !img.naturalHeight) return;
    const bounds=owner.getBoundingClientRect(), ratio=img.naturalWidth/img.naturalHeight;
    if (!bounds.width || !bounds.height) return;
    if (inRoster) {
      const active=by('active-field'), pitch=active.querySelector('.draft-pitch');
      if (!pitch) return;
      const frame=pitch.getBoundingClientRect();
      if (!frame.width || !frame.height) return;
      const h=Math.min(frame.height,frame.width/ratio);
      fieldPreview.style.width=(h*ratio)+'px';
      fieldPreview.style.height=h+'px';
      fieldPreview.src=img.currentSrc || img.src;
      if (fieldPreview.parentElement!==active) active.append(fieldPreview);
      fieldPreview.hidden=false;
      active.classList.add('previewing');
      return;
    }
    const viewW=document.documentElement.clientWidth, viewH=document.documentElement.clientHeight;
    const imageHeight=Math.min(bounds.height,bounds.width/ratio);
    // Eight times the displayed photo, limited only by the available viewport.
    const h=Math.min(Math.max(imageHeight*8,448),viewH-24,(viewW-24)/ratio);
    const w=h*ratio;
    const clamp=(n,min,max)=>Math.max(min,Math.min(n,max));
    photoPreview.style.width=w+'px';
    photoPreview.style.height=h+'px';
    photoPreview.style.left=clamp(bounds.left+(bounds.width-w)/2,12,viewW-w-12)+'px';
    photoPreview.style.top=clamp(bounds.top+(bounds.height-h)/2,12,viewH-h-12)+'px';
    photoPreview.src=img.currentSrc || img.src;
    photoPreview.hidden=false;
  }
  for (const event of ['scroll','resize','hashchange','blur']) window.addEventListener(event,()=>hidePhotoPreview(),true);
  function avatar(p,inRoster=false) {
    const tile = make('span','draft-avatar');
    tile.setAttribute('aria-hidden','true');
    if (p.photo) {
      const img = make('img');
      img.alt=''; img.draggable=false;
      img.onerror=()=>{hidePhotoPreview(tile);img.remove();tile.classList.remove('has-photo');};
      img.onload=()=>{
        if (img.naturalWidth && img.naturalHeight) tile.style.setProperty('--photo-ratio',String(img.naturalWidth/img.naturalHeight));
      };
      img.src=p.photo;
      tile.classList.add('has-photo');
      tile.append(img);
      tile.onpointerenter=e=>{
        if (e.pointerType!=='mouse' || dragging!==null) return;
        hidePhotoPreview();
        previewOwner=tile;
        photoTimer=setTimeout(()=>showPhotoPreview(tile,img,inRoster),500);
      };
      tile.onpointerleave=()=>hidePhotoPreview(tile);
      tile.onpointerdown=()=>hidePhotoPreview(tile);
    }
    return tile;
  }
  function help(message) {
    const info = by('draft-help');
    if (message) info.textContent = message;
    else if (count() === size) info.textContent = captainsReady() ? 'Усі три команди укомплектовані, капітани обрані.' : 'Усі гравці розподілені. Обери капітана для кожної команди.';
    else if (vacancy() === -1) info.textContent = 'Наступний хід — ' + teams[teamOf(turn+1)].name + '. Натисни →';
    else if (!people.some(named)) info.textContent = 'Натисни «Список на матч», щоб додати учасників.';
    else if (selected !== null) info.textContent = full(person(selected)) + ' · Обери позицію на полі.';
    else info.textContent = 'Перетягни гравця або натисни на нього, а потім на позицію.';
  }
  function paintSelection() {
    [...by('pool').children].forEach((card,i)=>card.setAttribute('aria-pressed', String(selected===i)));
    by('active-field').classList.toggle('placing',selected!==null);
    help();
  }
  function choose(i) {
    if (finished || used(i)) return;
    if (vacancy() === -1) return help('Вибір зроблено. Натисни → або зніми гравця з поля.');
    selected = selected===i ? null : i;
    paintSelection();
  }
  function place(i,slot) {
    const index = vacancy();
    if (finished || index < 0 || !Number.isInteger(i) || i<0 || i>=size || used(i) ||
        !slots[slot] || picks.some((p,j)=>teamOf(j)===teamOf(turn) && p?.slot===slot)) return;
    picks[index] = {player:i,slot};
    change();
  }
  function remove(i) {
    if (finished || !picks[i] || teamOf(i)!==teamOf(turn)) return;
    picks[i]=null;
    change();
    help('Гравець знову доступний. Вибери заміну.');
  }
  function toggleCaptain(index) {
    const pick=picks[index]; if (!pick) return;
    // A confirmed lineup must always retain one captain on each team.
    if ((finished || reviewing) && pick.captain) return;
    const enabled=!pick.captain, team=teamOf(index);
    picks.forEach((p,i)=>{if(p && teamOf(i)===team) p.captain=false;});
    pick.captain=enabled;
    change();
  }
  function change() {
    selected = null; dragging = null;
    save(); render();
  }
  function drawPool() {
    const pool=by('pool');
    pool.replaceChildren();
    for (let i=0;i<size;i++) {
      const p=person(i), card=make('button','candidate'), text=make('span','draft-identity');
      card.type='button'; card.disabled=used(i);
      card.draggable=!card.disabled;
      card.setAttribute('aria-label',full(p)+(card.disabled?' · обрано':''));
      card.setAttribute('aria-pressed','false');
      card.title=full(p);
      text.append(make('span','given',p.first),make('span','family',p.last));
      const photo=avatar(p,true);
      card.append(make('span','grip'),text,photo);
      card.onpointerdown=()=>hidePhotoPreview();
      card.onclick=()=>choose(i);
      card.ondragstart=e=>{
        hidePhotoPreview();
        if (used(i) || vacancy() === -1) {e.preventDefault();help('Спочатку перейди до наступного ходу.');return;}
        e.dataTransfer.effectAllowed='move';
        e.dataTransfer.setData('text/plain',String(i));
        selected=dragging=i;
        paintSelection();
      };
      card.ondragend=()=>{
        dragging=null;
        by('active-field').querySelectorAll('.over').forEach(n=>n.classList.remove('over'));
      };
      pool.append(card);
    }
  }
  const markings = `<svg viewBox="0 0 400 500" class="pitch-lines" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6">
    <rect x="13" y="13" width="374" height="474" rx="1"/>
    <path d="M13 250h374 M89 13v76h222V13 M145 13v29h110V13 M89 487v-76h222v76 M145 487v-29h110v29
      M159 89Q200 134 241 89 M159 411Q200 366 241 411
      M13 29a16 16 0 0 0 16-16 M371 13a16 16 0 0 0 16 16 M13 471a16 16 0 0 1 16 16 M371 487a16 16 0 0 1 16-16"/>
    <circle cx="200" cy="250" r="49"/>
    <g fill="currentColor"><circle cx="200" cy="250" r="2"/><circle cx="200" cy="65" r="1.7"/><circle cx="200" cy="435" r="1.7"/></g>
  </svg>`;
  function field(team, readOnly=false) {
    const pitch = make('div','draft-pitch');
    pitch.innerHTML=markings;
    pitch.style.setProperty('--team',teams[team].color);
    slots.forEach(([code,x,y,title],s)=>{
      const index=picks.findIndex((p,i)=>teamOf(i)===team && p?.slot===s);
      const zone = make(readOnly && index < 0?'div':'button','zone');
      if (!readOnly || index >= 0) zone.type='button';
      zone.style.left=x+'%';zone.style.top=y+'%';
      if (index >= 0) {
        const p=person(picks[index].player);
        const captain=picks[index].captain===true;
        zone.classList.add('taken');
        if (captain) zone.classList.add('captain');
        zone.append(avatar(p),make('strong','',p.last),make('span','',p.first));
        const label=title+' · '+full(p)+(captain?' · Капітан':'');
        zone.title=full(p)+(captain?' · Капітан':'');
        if (readOnly) {
          zone.setAttribute('aria-pressed',String(captain));
          zone.setAttribute('aria-label',label+(captain?' · Обрано':' · Обрати капітаном'));
          zone.onclick=()=>toggleCaptain(index);
        } else {
          zone.setAttribute('aria-label',label+' · Дії з гравцем');
          zone.title+=' · Натисни для дій; ПКМ, щоб зняти з поля';
          zone.oncontextmenu=e=>{e.preventDefault();remove(index);};
          zone.onclick=()=>{
            hidePhotoPreview();
            removeTarget=index;
            by('remove-name').textContent=full(p);
            by('captain-action').textContent=captain?'Зняти капітанство':'Обрати капітаном';
            by('remove-dialog').returnValue='';
            by('remove-dialog').showModal();
          };
        }
      } else {
        zone.classList.add('free');
        zone.append(make('span','slot-code',code));
        zone.title=title;
        zone.setAttribute('aria-label',title);
        if (!readOnly) {
          zone.ondragover=e=>{
            if (dragging===null || vacancy()<0) return;
            e.preventDefault();e.dataTransfer.dropEffect='move';zone.classList.add('over');
          };
          zone.ondragleave=()=>zone.classList.remove('over');
          zone.ondrop=e=>{e.preventDefault();place(dragging,s);};
          zone.onclick=()=>selected===null ? help('Спочатку обери гравця зі списку.') : place(selected,s);
        }
      }
      pitch.append(zone);
    });
    return pitch;
  }
  function teamBanner(heading,team){
    heading.className='team-banner '+team.banner;
    heading.setAttribute('aria-label',team.name);
    heading.textContent=team.name;
    heading.style.color=team.color;
  }
  function render() {
    hidePhotoPreview();
    const summary=finished || reviewing;
    by('draft-board').hidden=summary; by('draft-end').hidden=!summary;
    by('edit-pool').hidden=summary;
    by('final-fields').replaceChildren();
    if (summary) {
      const missing=missingCaptains();
      by('captain-help').textContent=reviewing
        ? (missing.length ? 'Обери капітанів: '+missing.map(t=>t.name).join(', ')+'. Натисни на гравця на полі.' : 'Усі три капітани обрані. Можна завершити розподіл.')
        : 'Натисни на іншого гравця, щоб змінити капітана команди.';
      by('confirm-captains').hidden=!reviewing;
      by('confirm-captains').disabled=missing.length!==0;
      teams.forEach((team,i)=>{
        const col=make('div','final-team'), title=make('h3','',team.name);
        teamBanner(title,team);col.append(title,field(i,true));by('final-fields').append(col);
      });
      return;
    }
    const team=teamOf(turn);
    by('match-label').textContent=matchDate ? 'Матч · '+matchDate.split('-').reverse().join('.') : 'Гравці на матч';
    by('picked-count').textContent='Вибрано ' + count() + ' / ' + size;
    teamBanner(by('current-team'),teams[team]);
    by('turn-info').textContent='Хід ' + (turn+1) + ' / ' + size;
    by('previous').disabled=turn===0 && !picks[0];
    by('forward').disabled=turn===size-1 || vacancy()!==-1;
    by('finish').hidden=count()!==size;
    by('finish').textContent=captainsReady()?'Завершити':'Обрати капітанів';
    by('active-field').classList.remove('placing');
    by('active-field').replaceChildren(field(team));
    drawPool();paintSelection();
  }
  by('forward').onclick=()=>{
    if (turn<size-1 && vacancy()===-1) {turn++;change();}
  };
  by('previous').onclick=()=>{
    if (!picks[turn] && turn>0) turn--;
    picks[turn]=null;
    change();
  };
  by('finish').onclick=()=>{
    if (count()!==size) return;
    reviewing=!captainsReady(); finished=!reviewing;change();window.scrollTo(0,0);
  };
  by('confirm-captains').onclick=()=>{
    if (!reviewing || count()!==size || !captainsReady()) return;
    reviewing=false;finished=true;change();window.scrollTo(0,0);
  };
  by('resume').onclick=()=>{reviewing=false;finished=false;change();window.scrollTo(0,0);};
  function restartDraft(){
    if (count() && !confirm('Очистити всі три поля? Список гравців залишиться.')) return;
    picks=empty();turn=0;finished=false;reviewing=false;change();window.scrollTo(0,0);
  }
  by('restart').onclick=restartDraft;
  by('restart-draft').onclick=restartDraft;
  by('remove-dialog').onclose=()=>{
    if (by('remove-dialog').returnValue==='remove') remove(removeTarget);
    else if (by('remove-dialog').returnValue==='captain' && removeTarget!==null) toggleCaptain(removeTarget);
    removeTarget=null;
  };

  // Match attendance is independent of the public club directory.
  const editor=by('pool-dialog');
  const surnameFirst=p=>[p.last,p.first].filter(Boolean).join(' ');
  const inputName=p=>p?.inputName || (p ? surnameFirst(p) : '');
  const nameKeys=p=>[normalize(surnameFirst(p)),normalize(full(p))];
  const matching=name=>{
    const key=normalize(name);
    const matches=database.filter(p=>nameKeys(p).includes(key));
    return matches.length===1 ? matches[0] : null;
  };
  function resolve(name) {
    const record=matching(name);
    if (record) return {...record,inputName:name};
    // Unknown players are still valid participants, with a blue avatar.
    return {...fromCard({name}),inputName:name};
  }
  function readNames(text) {
    return text.split(/\r?\n/).map(line=>line.trim()
      .replace(/^(?:\d+[.)\-:]\s*|[-–—•*]\s+)/,'')
      .trim().replace(/\s+/g,' ')).filter(Boolean);
  }
  function preview() {
    const names=readNames(by('match-names').value);
    const rows=names.map(resolve);
    const seen=new Set();
    let error='';
    if (rows.length>size) error='Можна додати максимум '+size+' гравців.';
    for (const p of rows) {
      const keys=[...nameKeys(p),...(p.id ? ['id:'+p.id] : [])];
      if (p.inputName.length>80) {error='Ім’я має містити не більше 80 символів.';break;}
      if (keys.some(k=>seen.has(k))) {error='Повторюється «'+p.inputName+'». Уточни список.';break;}
      keys.forEach(k=>seen.add(k));
    }
    const photos=rows.filter(p=>p.photo).length;
    by('roster-count').textContent=rows.length+' / '+size;
    by('match-status').textContent=databaseLoaded
      ? 'Фото з бази: '+photos+' з '+rows.length+(rows.length<size ? ' · Вільних місць: '+(size-rows.length) : '')
      : 'База ще не завантажена. Фото підставляться, коли вона буде доступна.';
    by('form-error').textContent=error;
    by('save-pool').disabled=!!error;
    return error ? null : empty().map((_,i)=>rows[i] || null);
  }
  by('match-names').oninput=preview;
  by('edit-pool').onclick=()=>{
    by('match-names').value=people.map(inputName).join('\n').trimEnd();
    by('match-date').value=matchDate;
    by('local-file').value='';
    by('file-hint').textContent='';
    preview();
    editor.showModal();editor.scrollTop=0;
  };
  by('dismiss').onclick=()=>editor.close();
  by('pick-file').onclick=()=>by('local-file').click();
  by('local-file').onchange=async e=>{
    const file=e.target.files[0]; if (!file) return;
    try {
      if (file.size>20*1024*1024) throw Error('Файл має бути до 20 МБ.');
      const contents=await file.text();
      let names;
      if (/\.json$/i.test(file.name || '') || contents.trimStart().startsWith('{')) {
        const data=JSON.parse(contents);
        if (data.format!=='teremok-players-v1' || !Array.isArray(data.players) ||
            data.players.some(p=>typeof p?.name!=='string' || /[\r\n]/.test(p.name) || !p.name.trim())) throw Error('Некоректний JSON Teremok.');
        names=data.players.map(p=>p.name);
      } else names=readNames(contents);
      if (!names.length || names.length>size) throw Error('У файлі має бути від 1 до 27 імен.');
      if (names.some(n=>n.trim().length>80)) throw Error('Перевір імена у файлі (до 80 символів).');
      by('match-names').value=names.join('\n');
      by('file-hint').textContent='Завантажено '+names.length+' імен. Перевір список перед збереженням.';
      preview();
    } catch (err) {by('file-hint').textContent=err.message;}
    e.target.value='';
  };
  by('pool-form').onsubmit=e=>{
    e.preventDefault();
    const rows=preview();
    if (!rows) return;
    const date=by('match-date').value;
    const same=(a,b)=>!a&&!b || !!a&&!!b&&nameKeys(a).some(k=>nameKeys(b).includes(k));
    const changed=date!==matchDate || people.some((p,i)=>!same(p,rows[i]));
    if (changed && count()) {
      if (!confirm('Змінити список на матч? Поточний розподіл команд буде скинуто.')) return;
      picks=empty();turn=0;finished=false;reviewing=false;
    }
    people=rows;matchDate=date;custom=true;
    editor.close();change();
  };
  function setDatabase(records) {
    database=records.map(fromCard);
    databaseLoaded=true;
    // Never add directory members who were not submitted for this match.
    // Refresh photos even when a profile is added after match attendance was entered.
    people=people.map(p=>{
      if (!p) return null;
      const record=matching(inputName(p));
      return record ? {...record,inputName:inputName(p)} : {...p,photo:'',id:null};
    });
    if (editor.open) preview();
    save();render();
  }
  restore();render();
  return {setDatabase};
})();

