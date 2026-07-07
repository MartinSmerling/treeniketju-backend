(function(){
  const API = '';
  const LS_TOKEN = 'treeniketju_token';
  const LS_USER = 'treeniketju_current_user';
  const LS_THEME = 'treeniketju_theme';

  let entries = [];
  let profiles = null;
  let myProfile = null;
  let token = localStorage.getItem(LS_TOKEN) || null;
  let currentUser = localStorage.getItem(LS_USER) || null;
  let pendingProfile = null;
  let selectedPerson = 'A';
  let selectedIntensity = 3;
  let pendingPhoto = null;
  let editingId = null;

  const TYPE_PRESETS = ['Voima', 'Kestävyys', 'Liikkuvuus', 'Laji'];
  const THEMES = [
    {id:'dark', label:'Tumma', a:'#7d9a63', b:'#c06a3d'},
    {id:'light', label:'Vaalea', a:'#5f7a3f', b:'#b25a2e'},
    {id:'meri', label:'Meri', a:'#3f9bb0', b:'#e0913f'},
    {id:'sunset', label:'Auringonlasku', a:'#d9793c', b:'#a5455a'},
  ];
  const ACHIEVEMENTS = [
    {id:'a1', target:1, kind:'count', title:'Ensimmäinen splitti', desc:'Yksi treeni kirjattu.'},
    {id:'a2', target:10, kind:'count', title:'Kymppi ketjussa', desc:'10 treeniä yhteensä.'},
    {id:'a3', target:25, kind:'count', title:'Neljännespiste', desc:'25 treeniä yhteensä.'},
    {id:'a4', target:50, kind:'count', title:'Puoli sataa', desc:'50 treeniä yhteensä.'},
    {id:'a5', target:100, kind:'count', title:'Satakerholainen', desc:'100 treeniä yhteensä.'},
    {id:'a6', target:7, kind:'streak', title:'Viikon putki', desc:'7 peräkkäistä treenipäivää.'},
    {id:'a7', target:30, kind:'streak', title:'Kuukauden ketju', desc:'30 peräkkäistä treenipäivää.'},
    {id:'a8', target:10, kind:'teamwork', title:'Synkassa', desc:'10 päivää, jolloin molemmat treenasivat.'},
  ];

  function pad(n){return n<10?'0'+n:''+n;}
  function toDateStr(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());}
  function todayStr(){return toDateStr(new Date());}
  function escapeHtml(s){return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  function initials(name){return (name||'?').trim().slice(0,2).toUpperCase();}

  function showToast(msg){
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.style.display = 'block';
    clearTimeout(showToast._h);
    showToast._h = setTimeout(()=>{ t.style.display = 'none'; }, 4000);
  }
  function setOffline(isOffline){
    document.getElementById('connStatus').classList.toggle('offline', isOffline);
  }

  async function api(path, options){
    options = options || {};
    const headers = Object.assign({'Content-Type':'application/json'}, options.headers || {});
    if(token) headers['Authorization'] = 'Bearer ' + token;
    let res;
    try{
      res = await fetch(API + path, Object.assign({}, options, {headers}));
    }catch(err){
      setOffline(true);
      showToast('Ei yhteyttä palvelimeen. Tarkista verkkoyhteys ja yritä uudelleen.');
      throw err;
    }
    setOffline(false);
    if(res.status === 401){
      token = null; currentUser = null;
      localStorage.removeItem(LS_TOKEN); localStorage.removeItem(LS_USER);
      showLogin();
      const body = await res.json().catch(()=>({}));
      throw new Error(body.error || 'Ei kirjautunut');
    }
    if(!res.ok){
      const body = await res.json().catch(()=>({}));
      const msg = body.error || ('Virhe (' + res.status + ')');
      showToast(msg);
      throw new Error(msg);
    }
    return res.json();
  }

  async function fetchState(){
    const data = await api('/api/state');
    profiles = {};
    data.profiles.forEach(p=>{ profiles[p.id] = p; });
    entries = data.entries;
  }
  async function fetchMyProfile(){
    if(!token) return;
    myProfile = await api('/api/profile/me');
  }

  function applyTheme(id, persist){
    if(!THEMES.some(t=>t.id===id)) id = 'dark';
    document.documentElement.setAttribute('data-theme', id);
    renderThemeRow(id);
    if(persist) localStorage.setItem(LS_THEME, id);
  }
  function renderThemeRow(activeId){
    const row = document.getElementById('themeRow');
    if(!row) return;
    row.innerHTML = THEMES.map(t=>`<button type="button" class="theme-swatch ${t.id===activeId?'active':''}" data-theme-pick="${t.id}" title="${t.label}" style="background:linear-gradient(135deg, ${t.a} 0 50%, ${t.b} 50% 100%);"></button>`).join('');
    row.querySelectorAll('[data-theme-pick]').forEach(btn=>{
      btn.addEventListener('click', ()=> applyTheme(btn.dataset.themePick, true));
    });
  }

  function showLogin(){
    document.getElementById('loginScreen').style.display = 'flex';
    document.getElementById('appScreen').style.display = 'none';
    renderProfilePicks();
  }
  async function showApp(){
    document.getElementById('loginScreen').style.display = 'none';
    document.getElementById('appScreen').style.display = 'block';
    document.getElementById('dateInput').value = todayStr();
    try{
      await fetchMyProfile();
      await renderAll();
    }catch(e){}
  }

  function renderProfilePicks(){
    const box = document.getElementById('profilePicks');
    if(!profiles){ box.innerHTML = '<div class="empty">Ladataan...</div>'; return; }
    box.innerHTML = ['A','B'].map(id=>{
      const p = profiles[id];
      const avatarHtml = p.avatar ? `<img class="avatar" src="${p.avatar}">` : `<div class="avatar ${id.toLowerCase()}">${initials(p.name)}</div>`;
      return `<div class="profile-pick" data-pick="${id}">
        ${avatarHtml}
        <div class="pname">${escapeHtml(p.name)}</div>
        <div class="pstate">${p.hasPin ? 'Kirjaudu PIN:llä' : 'Ei vielä PIN-koodia'}</div>
      </div>`;
    }).join('');
    box.querySelectorAll('[data-pick]').forEach(el=>{
      el.addEventListener('click', ()=>openPinModal(el.dataset.pick));
    });
  }

  function openPinModal(profileId){
    pendingProfile = profileId;
    const p = profiles[profileId];
    document.getElementById('pinErr').textContent = '';
    document.getElementById('pinInput').value = '';
    if(p.hasPin){
      document.getElementById('pinTitle').textContent = 'Kirjaudu — ' + p.name;
      document.getElementById('pinDesc').textContent = 'Syötä oma PIN-koodisi.';
    } else {
      document.getElementById('pinTitle').textContent = 'Aseta PIN — ' + p.name;
      document.getElementById('pinDesc').textContent = 'Neljä numeroa riittää — näin vain sinä kirjaudut omalla profiilillasi.';
    }
    document.getElementById('pinModal').style.display = 'flex';
    document.getElementById('pinInput').focus();
  }
  function closePinModal(){
    document.getElementById('pinModal').style.display = 'none';
    pendingProfile = null;
  }
  document.getElementById('pinCancel').addEventListener('click', closePinModal);
  document.getElementById('pinInput').addEventListener('keydown', e=>{ if(e.key==='Enter') confirmPin(); });
  document.getElementById('pinConfirm').addEventListener('click', confirmPin);

  async function confirmPin(){
    const val = document.getElementById('pinInput').value.trim();
    if(!/^\d{4}$/.test(val)){ document.getElementById('pinErr').textContent = 'PIN on neljä numeroa.'; return; }
    try{
      const res = await api('/api/login', {method:'POST', body: JSON.stringify({profileId: pendingProfile, pin: val})});
      token = res.token;
      currentUser = pendingProfile;
      selectedPerson = currentUser;
      localStorage.setItem(LS_TOKEN, token);
      localStorage.setItem(LS_USER, currentUser);
      closePinModal();
      await showApp();
    }catch(e){
      document.getElementById('pinErr').textContent = e.message === 'Väärä PIN' ? 'Väärä PIN, yritä uudelleen.' : e.message;
    }
  }

  document.getElementById('switchUserBtn').addEventListener('click', ()=>{
    token = null; currentUser = null; myProfile = null;
    localStorage.removeItem(LS_TOKEN); localStorage.removeItem(LS_USER);
    showLogin();
  });

  document.getElementById('refreshBtn').addEventListener('click', async ()=>{
    try{
      await fetchState();
      if(token) await fetchMyProfile();
      await renderAll();
      if(document.getElementById('view-profile').classList.contains('active')) renderProfileView();
      showToast('Päivitetty.');
    }catch(e){}
  });
  window.addEventListener('focus', async ()=>{
    if(!currentUser) return;
    try{
      await fetchState();
      await renderAll();
      if(document.getElementById('view-profile').classList.contains('active')) renderProfileView();
    }catch(e){}
  });

  document.getElementById('settingsBtn').addEventListener('click', ()=>{
    document.getElementById('curPinInput').value = '';
    document.getElementById('newPinInput').value = '';
    document.getElementById('newPinInput2').value = '';
    document.getElementById('pinChangeErr').textContent = '';
    document.getElementById('pinChangeOk').textContent = '';
    renderThemeRow(document.documentElement.getAttribute('data-theme') || 'dark');
    document.getElementById('settingsModal').style.display = 'flex';
  });
  document.getElementById('settingsClose').addEventListener('click', ()=>{
    document.getElementById('settingsModal').style.display = 'none';
  });
  document.getElementById('pinChangeBtn').addEventListener('click', async ()=>{
    const cur = document.getElementById('curPinInput').value.trim();
    const n1 = document.getElementById('newPinInput').value.trim();
    const n2 = document.getElementById('newPinInput2').value.trim();
    const errEl = document.getElementById('pinChangeErr');
    const okEl = document.getElementById('pinChangeOk');
    okEl.textContent = '';
    if(!/^\d{4}$/.test(n1)){ errEl.textContent = 'Uusi PIN täytyy olla neljä numeroa.'; return; }
    if(n1 !== n2){ errEl.textContent = 'Uudet PIN-koodit eivät täsmää.'; return; }
    try{
      await api('/api/change-pin', {method:'POST', body: JSON.stringify({currentPin: cur, newPin: n1})});
      errEl.textContent = '';
      okEl.textContent = 'PIN vaihdettu!';
      document.getElementById('curPinInput').value = '';
      document.getElementById('newPinInput').value = '';
      document.getElementById('newPinInput2').value = '';
    }catch(e){
      errEl.textContent = e.message;
    }
  });

  document.querySelectorAll('.tab-btn').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      document.querySelectorAll('.tab-btn').forEach(b=>b.classList.remove('active'));
      document.querySelectorAll('.view').forEach(v=>v.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById('view-'+btn.dataset.view).classList.add('active');
      if(btn.dataset.view==='profile') renderProfileView();
    });
  });

  function fileToCompressedDataURL(file, maxDim, quality){
    return new Promise((resolve, reject)=>{
      const reader = new FileReader();
      reader.onload = ()=>{
        const img = new Image();
        img.onload = ()=>{
          let w = img.width, h = img.height;
          if(w > h && w > maxDim){ h = Math.round(h*maxDim/w); w = maxDim; }
          else if(h > maxDim){ w = Math.round(w*maxDim/h); h = maxDim; }
          const canvas = document.createElement('canvas');
          canvas.width = w; canvas.height = h;
          canvas.getContext('2d').drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  document.getElementById('photoInput').addEventListener('change', async (e)=>{
    const file = e.target.files[0];
    if(!file) return;
    try{
      pendingPhoto = await fileToCompressedDataURL(file, 800, 0.55);
      const prev = document.getElementById('photoPreview');
      prev.src = pendingPhoto;
      prev.style.display = 'inline-block';
      document.getElementById('photoClear').style.display = 'inline-block';
    }catch(err){ showToast('Kuvan käsittely epäonnistui.'); }
  });
  document.getElementById('photoClear').addEventListener('click', ()=>{
    pendingPhoto = null;
    document.getElementById('photoInput').value = '';
    document.getElementById('photoPreview').style.display = 'none';
    document.getElementById('photoClear').style.display = 'none';
  });

  document.getElementById('lightbox').addEventListener('click', ()=>{
    document.getElementById('lightbox').style.display = 'none';
  });
  function openLightbox(src){
    document.getElementById('lightboxImg').src = src;
    document.getElementById('lightbox').style.display = 'flex';
  }

  async function renderAll(){
    renderWhoAmI();
    renderPersonRow();
    renderTypeChips();
    renderIntensity();
    renderChain();
    renderStats();
    renderBadges();
    renderHistory();
  }

  function renderWhoAmI(){
    const p = profiles[currentUser];
    const av = document.getElementById('whoamiAvatar');
    if(p.avatar){ av.innerHTML = `<img src="${p.avatar}" style="width:100%;height:100%;border-radius:50%;object-fit:cover;">`; av.className='avatar'; }
    else { av.textContent = initials(p.name); av.className = 'avatar ' + currentUser.toLowerCase(); }
    document.getElementById('whoamiName').textContent = p.name;
  }

  function renderPersonRow(){
    const row = document.getElementById('personRow');
    const a = profiles.A, b = profiles.B;
    const opts = [
      {v:'A', label:a.name, cls:''},
      {v:'B', label:b.name, cls:'b'},
      {v:'both', label:'Yhdessä', cls:''}
    ];
    row.innerHTML = opts.map(o=>`<button type="button" class="chip-btn ${o.v===selectedPerson?'active '+o.cls:''}" data-person="${o.v}">${escapeHtml(o.label)}</button>`).join('');
    row.querySelectorAll('button').forEach(btn=>{
      btn.addEventListener('click', ()=>{selectedPerson=btn.dataset.person; renderPersonRow();});
    });
  }

  function renderTypeChips(){
    const box = document.getElementById('typeChips');
    box.innerHTML = TYPE_PRESETS.map(t=>`<button type="button" class="chip-btn" data-type="${t}">${t}</button>`).join('');
    box.querySelectorAll('button').forEach(btn=>{
      btn.addEventListener('click', ()=>{document.getElementById('typeInput').value = btn.dataset.type;});
    });
  }

  function renderIntensity(){
    const row = document.getElementById('intensityRow');
    row.innerHTML = [1,2,3,4,5].map(n=>`<button type="button" class="chip-btn" data-i="${n}" style="padding:8px 12px;">${n}</button>`).join('');
    Array.from(row.children).forEach(btn=>{
      if(Number(btn.dataset.i)===selectedIntensity) btn.classList.add('active');
      btn.addEventListener('click', ()=>{selectedIntensity=Number(btn.dataset.i); renderIntensity();});
    });
  }

  function trainedSetForDay(dateStr){
    const people = new Set();
    entries.forEach(e=>{
      if(e.date===dateStr){
        if(e.person==='both'){people.add('A'); people.add('B');}
        else people.add(e.person);
      }
    });
    return people;
  }
  function allTrainedDates(){ const s = new Set(); entries.forEach(e=>s.add(e.date)); return s; }

  function computeCurrentStreak(){
    const dates = allTrainedDates();
    let streak = 0;
    let d = new Date();
    if(!dates.has(toDateStr(d))){ d.setDate(d.getDate()-1); }
    while(dates.has(toDateStr(d))){ streak++; d.setDate(d.getDate()-1); }
    return streak;
  }
  function computeLongestStreak(dateList){
    const dates = Array.from(dateList || allTrainedDates()).sort();
    if(dates.length===0) return 0;
    let longest = 1, run = 1;
    for(let i=1;i<dates.length;i++){
      const diff = Math.round((new Date(dates[i]) - new Date(dates[i-1]))/86400000);
      if(diff===1){ run++; } else if(diff>1){ run=1; }
      longest = Math.max(longest, run);
    }
    return longest;
  }

  function renderChain(){
    const chain = document.getElementById('chain');
    const days = [];
    const today = new Date();
    for(let i=20;i>=0;i--){ const d = new Date(today); d.setDate(d.getDate()-i); days.push(d); }
    let html = '';
    let prevTrained = false;
    days.forEach((d,idx)=>{
      const ds = toDateStr(d);
      const people = trainedSetForDay(ds);
      const trained = people.size>0;
      let dotClass = 'chain-dot';
      if(people.has('A') && people.has('B')) dotClass += ' both';
      else if(people.has('A')) dotClass += ' solo-a';
      else if(people.has('B')) dotClass += ' solo-b';
      const isToday = ds===todayStr();
      html += `<div class="chain-day ${isToday?'today':''}">`;
      if(idx>0) html += `<div class="chain-link ${trained && prevTrained ? 'on':''}"></div>`;
      html += `<div class="${dotClass}" title="${ds}"></div><div class="chain-daylabel">${d.getDate()}</div></div>`;
      prevTrained = trained;
    });
    chain.innerHTML = html;
    chain.scrollLeft = chain.scrollWidth;

    const streak = computeCurrentStreak();
    document.getElementById('streakNum').textContent = streak;
    const sub = document.getElementById('heroSub');
    if(trainedSetForDay(todayStr()).size>0){ sub.textContent = 'Tänään on jo treenattu. Hyvä duo.'; }
    else if(streak>0){ sub.textContent = 'Ketju on vielä ehjä — kirjaa tämän päivän treeni ennen puoltayötä.'; }
    else { sub.textContent = 'Kirjaa tämän päivän treeni, niin ketju alkaa uudelleen.'; }
  }

  function renderStats(){
    const a = profiles.A, b = profiles.B;
    const total = entries.length;
    const totalMinutes = entries.reduce((s,e)=>s+(Number(e.duration)||0),0);
    const countA = entries.filter(e=>e.person==='A'||e.person==='both').length;
    const countB = entries.filter(e=>e.person==='B'||e.person==='both').length;
    const longest = computeLongestStreak();
    const weekAgo = new Date(); weekAgo.setDate(weekAgo.getDate()-6);
    const thisWeek = entries.filter(e=>new Date(e.date) >= new Date(toDateStr(weekAgo))).length;
    const stats = [
      {num: total, lbl:'Treeniä yhteensä'},
      {num: longest, lbl:'Pisin putki'},
      {num: thisWeek, lbl:'Tällä viikolla'},
      {num: totalMinutes, lbl:'Minuuttia yhteensä'},
      {num: countA, lbl: a.name + ' treenit'},
      {num: countB, lbl: b.name + ' treenit'},
    ];
    document.getElementById('statsGrid').innerHTML = stats.map(s=>`<div class="stat"><div class="num">${s.num}</div><div class="lbl">${escapeHtml(s.lbl)}</div></div>`).join('');
  }

  function teamworkDaysCount(){
    const map = {};
    entries.forEach(e=>{
      if(!map[e.date]) map[e.date] = new Set();
      if(e.person==='both'){ map[e.date].add('A'); map[e.date].add('B'); }
      else map[e.date].add(e.person);
    });
    return Object.values(map).filter(s=>s.has('A')&&s.has('B')).length;
  }

  function renderBadges(){
    const total = entries.length;
    const longest = computeLongestStreak();
    const teamworkDays = teamworkDaysCount();
    document.getElementById('badges').innerHTML = ACHIEVEMENTS.map(a=>{
      const value = a.kind==='count' ? total : a.kind==='streak' ? longest : teamworkDays;
      const unlocked = value >= a.target;
      return `<div class="badge ${unlocked?'unlocked':''}"><div class="b-title">${a.title}</div><div class="b-desc">${a.desc}</div></div>`;
    }).join('');
  }

  function personLabel(p){
    if(p==='A') return profiles.A.name;
    if(p==='B') return profiles.B.name;
    return profiles.A.name + ' & ' + profiles.B.name;
  }

  function renderHistory(){
    const box = document.getElementById('history');
    if(entries.length===0){
      box.innerHTML = '<div class="empty">Ei vielä merkintöjä. Ensimmäinen treeni odottaa kirjaamista.</div>';
      return;
    }
    const sorted = [...entries].sort((a,b)=> (b.date+b.createdAt).localeCompare(a.date+a.createdAt));
    box.innerHTML = sorted.map(e=>{
      const cls = e.person==='B' ? 'b' : '';
      const dateFmt = new Date(e.date).toLocaleDateString('fi-FI', {day:'numeric', month:'short', year:'numeric'});
      return `<div class="entry ${cls} ${e.id===editingId?'editing':''}" data-id="${e.id}">
        <div class="entry-actions">
          <button class="edit" data-edit="${e.id}" title="Muokkaa merkintää">✎</button>
          <button class="del" data-del="${e.id}" title="Poista merkintä">✕</button>
        </div>
        <div class="entry-top"><span class="entry-who">${escapeHtml(personLabel(e.person))}</span><span class="entry-date">${dateFmt}</span></div>
        <div class="entry-type">${escapeHtml(e.type)}</div>
        <div class="entry-meta">${e.duration ? e.duration+' min · ' : ''}Teho ${e.intensity}/5</div>
        ${e.notes ? `<div class="entry-notes">${escapeHtml(e.notes)}</div>` : ''}
        ${e.photo ? `<img class="entry-photo" data-photo="${e.id}" src="${e.photo}">` : ''}
      </div>`;
    }).join('');
    box.querySelectorAll('[data-del]').forEach(btn=>{
      btn.addEventListener('click', async ()=>{
        try{
          await api('/api/entries/' + btn.dataset.del, {method:'DELETE'});
          entries = entries.filter(e=>e.id!==btn.dataset.del);
          if(editingId===btn.dataset.del) cancelEdit();
          await renderAll();
        }catch(e){}
      });
    });
    box.querySelectorAll('[data-edit]').forEach(btn=>{
      btn.addEventListener('click', ()=> startEdit(btn.dataset.edit));
    });
    box.querySelectorAll('[data-photo]').forEach(img=>{
      img.addEventListener('click', ()=> openLightbox(img.src));
    });
  }

  function startEdit(id){
    const e = entries.find(x=>x.id===id);
    if(!e) return;
    editingId = id;
    selectedPerson = e.person;
    selectedIntensity = e.intensity || 3;
    document.getElementById('typeInput').value = e.type || '';
    document.getElementById('dateInput').value = e.date || todayStr();
    document.getElementById('durationInput').value = e.duration || '';
    document.getElementById('notesInput').value = e.notes || '';
    pendingPhoto = e.photo || null;
    const prev = document.getElementById('photoPreview');
    const clearBtn = document.getElementById('photoClear');
    if(pendingPhoto){ prev.src = pendingPhoto; prev.style.display='inline-block'; clearBtn.style.display='inline-block'; }
    else { prev.style.display='none'; clearBtn.style.display='none'; }
    document.getElementById('formTitle').textContent = 'Muokkaa treeniä';
    document.getElementById('submitBtn').textContent = 'Tallenna muutokset';
    document.getElementById('cancelEditBtn').style.display = 'block';
    renderPersonRow();
    renderIntensity();
    renderHistory();
    document.querySelector('.card').scrollIntoView({behavior:'smooth', block:'start'});
  }
  function cancelEdit(){
    editingId = null;
    document.getElementById('formTitle').textContent = 'Kirjaa treeni';
    document.getElementById('submitBtn').textContent = 'Kirjaa treeni';
    document.getElementById('cancelEditBtn').style.display = 'none';
    clearForm();
    renderHistory();
  }
  function clearForm(){
    document.getElementById('typeInput').value='';
    document.getElementById('dateInput').value = todayStr();
    document.getElementById('durationInput').value='';
    document.getElementById('notesInput').value='';
    pendingPhoto = null;
    document.getElementById('photoInput').value = '';
    document.getElementById('photoPreview').style.display = 'none';
    document.getElementById('photoClear').style.display = 'none';
  }
  document.getElementById('cancelEditBtn').addEventListener('click', cancelEdit);

  document.getElementById('submitBtn').addEventListener('click', async ()=>{
    const type = document.getElementById('typeInput').value.trim();
    if(!type){ document.getElementById('typeInput').focus(); return; }
    const dateVal = document.getElementById('dateInput').value || todayStr();
    const duration = document.getElementById('durationInput').value;
    const notes = document.getElementById('notesInput').value.trim();
    const payload = {
      date: dateVal, person: selectedPerson, type: type,
      duration: duration ? Number(duration) : null,
      intensity: selectedIntensity, notes: notes, photo: pendingPhoto
    };

    try{
      if(editingId){
        await api('/api/entries/' + editingId, {method:'PUT', body: JSON.stringify(payload)});
        const e = entries.find(x=>x.id===editingId);
        if(e) Object.assign(e, payload);
        cancelEdit();
      } else {
        const created = await api('/api/entries', {method:'POST', body: JSON.stringify(payload)});
        entries.push(created);
        clearForm();
      }
      await renderAll();
    }catch(e){}
  });

  function renderProfileView(){
    const grid = document.getElementById('profileGrid');
    grid.innerHTML = ['A','B'].map(id=>{
      const p = profiles[id];
      const mine = id === currentUser;
      const countMine = entries.filter(e=>e.person===id||e.person==='both').length;
      const myDates = new Set(entries.filter(e=>e.person===id||e.person==='both').map(e=>e.date));
      const myLongest = computeLongestStreak(myDates);
      const avatarHtml = p.avatar ? `<img class="avatar" src="${p.avatar}">` : `<div class="avatar ${id.toLowerCase()}">${initials(p.name)}</div>`;
      const bio = mine ? (myProfile ? myProfile.bio : p.bio) : p.bio;
      const note = mine && myProfile ? myProfile.note : '';
      return `<div class="profile-card" data-profile="${id}">
        ${avatarHtml}
        ${mine ? `<label class="up-avatar" for="avatarInput-${id}">Vaihda kuva</label><input type="file" id="avatarInput-${id}" accept="image/*" capture="user" style="display:none;">` : ''}
        ${mine
          ? `<input class="pname-input" id="nameInput-${id}" value="${escapeHtml(p.name)}" maxlength="16">`
          : `<div class="pname-static">${escapeHtml(p.name)}</div>`}
        ${mine
          ? `<textarea class="bio" id="bioInput-${id}" rows="2" maxlength="80" placeholder="Oma treenimotto...">${escapeHtml(bio||'')}</textarea>`
          : `<div class="bio-static">${p.bio ? escapeHtml(p.bio) : '—'}</div>`}
        ${mine ? '<div class="you-badge">Sinä</div>' : ''}
        ${mine ? `<div class="note-label">Oma muistiinpano</div><textarea class="note" id="noteInput-${id}" rows="3" maxlength="500" placeholder="Vapaat muistiinpanot, tavoitteet, ohjelmat...">${escapeHtml(note||'')}</textarea>` : ''}
        <div class="profile-stats">
          <div><div class="num">${countMine}</div><div class="lbl">Treeniä</div></div>
          <div><div class="num">${myLongest}</div><div class="lbl">Paras putki</div></div>
        </div>
      </div>`;
    }).join('');

    ['A','B'].forEach(id=>{
      if(id !== currentUser) return;
      const nameEl = document.getElementById('nameInput-'+id);
      const bioEl = document.getElementById('bioInput-'+id);
      const noteEl = document.getElementById('noteInput-'+id);
      const avatarEl = document.getElementById('avatarInput-'+id);

      async function saveProfilePatch(patch){
        try{
          await api('/api/profile/me', {method:'PUT', body: JSON.stringify(patch)});
          await fetchState();
          await fetchMyProfile();
        }catch(e){}
      }

      if(nameEl) nameEl.addEventListener('change', async ()=>{
        const name = nameEl.value.trim() || profiles[id].name;
        await saveProfilePatch({name});
        await renderAll(); renderProfileView();
      });
      if(bioEl) bioEl.addEventListener('change', async ()=>{
        await saveProfilePatch({bio: bioEl.value.trim()});
      });
      if(noteEl) noteEl.addEventListener('change', async ()=>{
        await saveProfilePatch({note: noteEl.value.trim()});
      });
      if(avatarEl) avatarEl.addEventListener('change', async (e)=>{
        const file = e.target.files[0];
        if(!file) return;
        try{
          const dataUrl = await fileToCompressedDataURL(file, 300, 0.6);
          await saveProfilePatch({avatar: dataUrl});
          await renderAll(); renderProfileView();
        }catch(err){ showToast('Profiilikuvan käsittely epäonnistui.'); }
      });
    });
  }

  async function loadAll(){
    applyTheme(localStorage.getItem(LS_THEME) || 'dark', false);
    try{
      await fetchState();
    }catch(e){
      showLogin();
      return;
    }
    if(currentUser && token && profiles[currentUser]){
      selectedPerson = currentUser;
      await showApp();
    } else {
      token = null; currentUser = null;
      localStorage.removeItem(LS_TOKEN); localStorage.removeItem(LS_USER);
      showLogin();
    }
  }

  loadAll();
})();