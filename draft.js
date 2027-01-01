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
    {name:'Леви', color:'#ff535f'},
    {name:'Орли', color:'#ffd446'},
    {name:'Пантери', color:'#6399ff'}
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
  const normalize = str => str.trim().replace(/\s+/g,' ').normalize('NFC').toLocaleLowerCase('uk');
  const pad = n => String(n + 1).padStart(2, '0');
  const full = p => [p.first,p.last].filter(Boolean).join(' ');
  const named = p => !!(p?.first || p?.last);
  const fromCard = p => {
    const [last,...rest] = p.name.trim().split(/\s+/);
    return {last:rest.length ? last : '', first:rest.length ? rest.join(' ') : last,
            photo:p.photo || '', id:p.id || null};
  };
  let database = [], people = empty(), picks = empty();
  let turn = 0, selected = null, finished = false, custom = false, dragging = null;
  let edits = [], removeTarget = null;
  const used = i => picks.some(p => p?.player === i);
  const count = () => picks.filter(Boolean).length;
  // A removed older pick leaves its own turn open for a replacement.
  const vacancy = () => picks.findIndex((p,i) => !p && i <= turn && teamOf(i) === teamOf(turn));
  function save() {
    try {
      localStorage.setItem(key, JSON.stringify({turn,finished,custom,people,picks}));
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
      finished=!!s.finished && count()===size;
    } catch { /* An unavailable browser store need not prevent a new draft. */ }
  }
  function person(i) {
    return named(people[i]) ? people[i] : {first:'Гравець',last:'№' + pad(i)};
  }
  function avatar(p) {
    const circle = make('span','draft-avatar');
    circle.setAttribute('aria-hidden','true');
    if (p.photo) {
      const img = make('img');
      img.alt=''; img.draggable=false;
      img.onerror=()=>img.remove();
      img.src=p.photo;
      circle.append(img);
    }
    return circle;
  }
  function help(message) {
    const info = by('draft-help');
    if (message) info.textContent = message;
    else if (count() === size) info.textContent = 'Усі три команди укомплектовані.';
    else if (vacancy() === -1) info.textContent = 'Наступний хід — ' + teams[teamOf(turn+1)].name + '. Натисни →';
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
      card.append(make('span','grip'),text,avatar(p));
      card.onclick=()=>choose(i);
      card.ondragstart=e=>{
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
      const zone = make(readOnly?'div':'button','zone');
      zone.style.left=x+'%';zone.style.top=y+'%';
      if (index >= 0) {
        const p=person(picks[index].player);
        zone.classList.add('taken');
        zone.append(avatar(p),make('strong','',p.last),make('span','',p.first));
        zone.title=full(p);
        if (!readOnly) {
          zone.setAttribute('aria-label',title+' · '+full(p)+' · зняти з поля');
          zone.title+=' · ПКМ, щоб зняти з поля';
          zone.oncontextmenu=e=>{e.preventDefault();remove(index);};
          zone.onclick=()=>{
            removeTarget=index;
            by('remove-name').textContent=full(p);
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
  function render() {
    by('draft-board').hidden=finished; by('draft-end').hidden=!finished;
    by('edit-pool').hidden=finished;
    by('draft-title').textContent=finished?'Склади команд':'Склад команди';
    by('final-fields').replaceChildren();
    if (finished) {
      teams.forEach((team,i)=>{
        const col=make('div','final-team'), title=make('h3','',team.name);
        title.style.color=team.color;col.append(title,field(i,true));by('final-fields').append(col);
      });
      return;
    }
    const team=teamOf(turn);
    by('picked-count').textContent='Вибрано ' + count() + ' / ' + size;
    by('current-team').textContent=teams[team].name;
    by('current-team').style.color=teams[team].color;
    by('turn-info').textContent='Хід ' + (turn+1) + ' / ' + size;
    by('previous').disabled=turn===0 && !picks[0];
    by('forward').disabled=turn===size-1 || vacancy()!==-1;
    by('finish').hidden=count()!==size;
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
    finished=true;change();window.scrollTo(0,0);
  };
  by('resume').onclick=()=>{finished=false; change();window.scrollTo(0,0);};
  by('restart').onclick=()=>{
    if (count() && !confirm('Очистити всі три поля? Список гравців залишиться.')) return;
    picks=empty();turn=0;finished=false;change();
  };
  by('remove-dialog').onclose=()=>{
    if (by('remove-dialog').returnValue==='remove') remove(removeTarget);
    removeTarget=null;
  };

  // The editable list is local. Only the separate admin form writes to Supabase.
  const editor=by('pool-dialog');
  function editRows(source) {
    edits=empty().map((_,i)=>source[i] || null);
    by('pool-inputs').replaceChildren();
    by('form-error').textContent='';
    edits.forEach((p,i)=>{
      const row=make('div','name-row');
      row.append(make('span','',pad(i)));
      for (const [prop,label] of [['first','Ім’я'],['last','Прізвище']]) {
        const input=make('input');
        input.type='text';input.maxLength=64;input.autocomplete='off';
        input.setAttribute('aria-label',label+' '+(i+1));
        input.placeholder=prop==='first'?'Гравець':'№'+pad(i);
        input.value=p?.[prop] || '';
        row.append(input);
      }
      by('pool-inputs').append(row);
    });
  }
  by('edit-pool').onclick=()=>{
    editRows(people);
    by('local-file').value='';
    by('file-hint').textContent='';
    by('use-db').hidden=!database.length;
    editor.showModal(); editor.scrollTop=0;
  };
  by('dismiss').onclick=()=>editor.close();
  by('use-db').onclick=()=>{
    editRows(database);
    by('file-hint').textContent='З бази взято '+Math.min(size,database.length)+' з '+database.length+'.';
  };
  by('pick-file').onclick=()=>by('local-file').click();
  by('local-file').onchange=async e=>{
    const file=e.target.files[0]; if (!file) return;
    try {
      if (file.size>20*1024*1024) throw Error('Файл має бути до 20 МБ.');
      const data=JSON.parse(await file.text());
      if (data.format!=='teremok-players-v1' || !Array.isArray(data.players) ||
          !data.players.length || data.players.length>size) throw Error('Потрібен JSON Teremok для 1–27 гравців.');
      const rows=data.players.map(p=>{
        if (typeof p?.name!=='string' || !p.name.trim() || p.name.length>80) throw Error('Перевір імена у файлі.');
        if (p.photo) parseImportPhoto(p.photo);
        return fromCard({name:p.name,photo:p.photo});
      });
      editRows(rows);
      by('file-hint').textContent='Із файлу взято '+rows.length+' гравців. Вільних місць — '+(size-rows.length)+'.';
    } catch (err) {by('file-hint').textContent=err.message;}
    e.target.value='';
  };
  by('pool-form').onsubmit=e=>{
    e.preventDefault();
    const seen=new Set();
    const rows=[...by('pool-inputs').children].map((row,i)=>{
      const [first,last]=[...row.querySelectorAll('input')].map(input=>input.value.trim().replace(/\s+/g,' '));
      if (!first && !last) return null;
      const matches=p=>p && normalize(full(p))===normalize(full({first,last}));
      const record=matches(edits[i]) ? edits[i] : database.find(matches) || edits.find(matches);
      return {first,last,photo:record?.photo||'',id:record?.id||null};
    });
    for (const p of rows) {
      if (!p) continue;
      const name=normalize(full(p));
      if (seen.has(name)) {by('form-error').textContent='Повторюється ім’я «'+full(p)+'». Уточни його.';return;}
      seen.add(name);
    }
    const changed = picks.some(p=>p && named(people[p.player]) &&
      (!rows[p.player] || normalize(full(rows[p.player]))!==normalize(full(people[p.player]))));
    if (changed && !confirm('Зміни стосуються вже вибраних гравців. Замінити їх на тих самих позиціях?')) return;
    people=rows; custom=true;
    editor.close();change();
  };
  function setDatabase(records) {
    database=records.map(fromCard);
    if (!custom && !count() && !editor.open && selected===null) {
      people=empty().map((_,i)=>database[i] || null);
    } else {
      people=people.map(p=>{
        if (!p?.id) return p;
        return database.find(row=>row.id===p.id) || null;
      });
    }
    by('use-db').hidden=!database.length;
    save();render();
  }
  restore();render();
  return {setDatabase};
})();
