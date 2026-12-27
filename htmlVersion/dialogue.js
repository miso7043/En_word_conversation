// 대화 자료 로딩과 음성 재생. 공통 설정은 window.study를 사용한다.
(() => {
  const lessonList = document.querySelector('.lesson-list');
  const lessons = document.querySelector('#lessons');
  const content = document.querySelector('#content');
  const folder = document.querySelector('#folder');
  const loadStatus = document.querySelector('#load-status');
  const speechStatus = document.querySelector('#speech-status');
  const play = document.querySelector('#play');
  const stop = document.querySelector('#stop');
  const synth = window.speechSynthesis;
  const locales = new Set(['en-us', 'en-ca', 'en-gb', 'en-au', 'en-in']);
  const childVoice = /\b(?:child(?:ren)?|kid(?:s)?|junior|teen(?:ager)?|boy|girl|zippy|bahh|boing|bubbles|jester|good news|bad news|superstar)\b/i;
  const dateFormat = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' });
  let documents = [];
  let selected = null;
  let cards = [];
  let lines = [];
  let voices = [];
  let lastVoiceReport;
  let current = 0;
  let state = 'idle';
  let utterance = null;
  let loadVersion = 0;
  let repeatCount = 0;
  let roleTurn = null;
  let roleTimer = null;
  let playlistActive = false;
  const study = window.study;
  const config = study.settings;
  function savePosition() { if(selected) { const saved=study.read('html-progress-v1',{}); saved[selected.name]={position:current, line:lines[current] && {text:lines[current].text,speaker:lines[current].speaker}};study.write('html-progress-v1',saved); } }
  window.addEventListener('study-settings',()=>{if(selected){for(const entry of lines){entry.english.replaceChildren();study.text(entry.english,entry.text,config.hideEnglish,entry.keyPhrase,'영어 보기');if(entry.meaning){entry.meaning.replaceChildren();study.text(entry.meaning,entry.meaningText,config.hideMeaning,undefined,'해석 보기');}}}});
  study.next(()=>{if(!lines.length||!voices.length)return;if(!lines[current]?.voice)assignVoices();utterance=null;synth?.cancel();repeatCount=0;clearRoleTurn();for(const line of lines)line.element.classList.remove('reading');current++;state='playing';speakCurrent();});
  function selectedPlaylist() { const list=documents.filter(item=>study.checks.has(item.name)&&item.data.conversations.some(c=>c.lines.length));return config.order==='reverse'?list.toReversed():list; }


  function add(parent, tag, text, className) {
    const element = document.createElement(tag);
    if (text != null) element.textContent = text;
    if (className) element.className = className;
    parent.append(element);
    return element;
  }

  function describe(parent, description) {
    for (const paragraph of [].concat(description || [])) {
      if (paragraph) add(parent, 'p', paragraph, 'muted');
    }
  }

  function shuffle(items) {
    for (let index = items.length - 1; index > 0; index--) {
      const other = Math.floor(Math.random() * (index + 1));
      [items[index], items[other]] = [items[other], items[index]];
    }
    return items;
  }

  function assignVoices() {
    const groups = new Map([...locales].map(locale => [locale, []]));
    for (const voice of voices) groups.get(voiceLocale(voice)).push(voice);
    const regions = [...groups.values()].filter(region => region.length);

    for (const card of cards) {
      const { speakers, cast, entries } = card;
      const queues = regions.map(region => shuffle([...region]));
      const pool = [];
      // Sample one voice per region before using a second from any region.
      while (queues.some(queue => queue.length)) {
        for (const queue of shuffle(queues)) {
          if (queue.length) pool.push(queue.pop());
        }
      }
      const previous = card.lastFirstVoice;
      if (pool.length > 1 && voiceKey(pool[0]) === previous) {
        [pool[0], pool[1]] = [pool[1], pool[0]];
      }
      const mapping = new Map(speakers.map((speaker, index) => [
        speaker, pool.length ? pool[index % pool.length] : undefined
      ]));
      for (const entry of entries) entry.voice = mapping.get(entry.speaker);
      const assignments = speakers.map(speaker => {
        const voice = mapping.get(speaker);
        return voice && `${speaker} · ${voice.name} (${voice.lang})`;
      });
      cast.textContent = voices.length ? assignments.join(' / ') : '';
    }
  }

  function updateControls() {
    play.disabled = !lines.length || !voices.length;
    const playing = state === 'playing';
    const action = playing ? '일시정지' : state === 'paused' ? '이어 듣기' : '재생';
    play.setAttribute('data-playing', String(playing));
    play.setAttribute('aria-label', action);
    play.title = action;
    lines.forEach((line, index) => {
      const active = state !== 'idle' && current === index;
      const lineAction = active ? action : '이 대사부터 재생';
      line.button.disabled = !line.voice;
      line.button.setAttribute('aria-label', `${line.speaker} · ${line.lineNumber}번째 대사 · ${lineAction}`);
      line.button.title = lineAction;
    });
    stop.disabled = state === 'idle';
    study.play(playing);
  }

  function voiceStatus() {
    if (!synth) return '이 브라우저는 음성 재생을 지원하지 않습니다.';
    if (!voices.length) return '사용 가능한 미국·캐나다·영국·호주·인도 영어 음성이 없습니다.';
    if (cards.some(card => card.speakers.length > voices.length)) {
      return '사용 가능한 영어 음성이 부족해 일부 화자가 같은 목소리를 사용합니다.';
    }
    return '';
  }

  function voiceLocale(voice) {
    try {
      const locale = new Intl.Locale(voice.lang.replaceAll('_', '-'));
      return `${locale.language}-${locale.region || ''}`.toLowerCase();
    } catch {
      return '';
    }
  }

  function voiceKey(voice) {
    return `${voiceLocale(voice)}:${voice.voiceURI || voice.name}`;
  }

  function refreshVoices() {
    const seen = new Set();
    const eligibleVoices = [];
    for (const voice of synth?.getVoices() || []) {
      const key = voiceKey(voice);
      if (!locales.has(voiceLocale(voice)) || childVoice.test(voice.name) || seen.has(key)) continue;
      eligibleVoices.push(voice);
      seen.add(key);
    }
    const report = eligibleVoices.map(({ name, lang }) => ({ name, lang }));
    const signature = JSON.stringify(report);
    if (signature !== lastVoiceReport) {
      lastVoiceReport = signature;
      console.info(`[영어 대화 연습] 재생 가능 음성 ${report.length}개`);
      if (report.length) console.table(report);
    }
    if (state !== 'idle') return;
    voices = eligibleVoices;
    assignVoices();
    updateControls();
    speechStatus.textContent = voiceStatus();
  }

  function resetPlayback(message) {
    const wasActive = state !== 'idle';
    state = 'idle';
    utterance = null;
    current = 0; repeatCount=0;clearRoleTurn();study.play(false);
    if (wasActive) {
      synth.cancel();
      if (synth.paused) synth.resume();
    }
    for (const line of lines) line.element.classList.remove('reading');
    refreshVoices();
    if (message) speechStatus.textContent = message;
  }

  function clearRoleTurn(preserve = false) {
    if (roleTimer !== null) clearTimeout(roleTimer);
    roleTimer = null;
    if (!preserve) { roleTurn = null; content.querySelectorAll('.role-progress').forEach(element => element.remove()); }
  }
  function showRoleProgress(clock) {
    let container = clock.entry.element.querySelector('.role-progress');
    if (!container) {
      container = add(clock.entry.english.parentElement, 'div', null, 'role-progress');
      const bar = add(container, 'progress'); bar.setAttribute('aria-label', '내 역할 연습 진행'); add(container, 'p', '', 'muted');
    }
    const bar = container.querySelector('progress'); bar.max = clock.speechMs + 3000;
    if (clock.phase === 'speech') bar.removeAttribute('value'); else bar.value = clock.speechMs + 3000 - clock.remainingMs;
    container.querySelector('p').textContent = state === 'paused' ? '일시정지됨' : clock.phase === 'speech' ? '내 차례 · 음소거로 연습 중' : `내 차례 · 추가 시간 ${(clock.remainingMs / 1000).toFixed(1)}초`;
  }
  function advanceLine(entry) {
    entry.element.classList.remove('reading'); repeatCount++;
    if (repeatCount >= config.repeat) { repeatCount = 0; current++; }
    if (state === 'playing') speakCurrent(); else updateControls();
  }
  function tickRoleExtra(clock) {
    if (roleTurn !== clock || state !== 'playing') return;
    clock.remainingMs = Math.max(0, clock.deadline - performance.now()); showRoleProgress(clock);
    if (clock.remainingMs <= 0) { clearRoleTurn(); advanceLine(clock.entry); return; }
    roleTimer = setTimeout(() => tickRoleExtra(clock), Math.min(50, clock.remainingMs));
  }
  function speakCurrent() {
    if (current >= lines.length) {
      const list=selectedPlaylist(), index=list.indexOf(selected), next=playlistActive&&index>=0?list[index+1]:null;
      resetPlayback('재생이 끝났습니다.');savePosition();
      if(next){showDocument(next);current=0;startOrResume();}else playlistActive=false;
      return;
    }
    updateControls();
    const entry = lines[current];
    savePosition();
    const myTurn = !!config.role && entry.speaker === config.role;
    entry.element.classList.add('reading');
    entry.element.scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'center'
    });
    speechStatus.textContent = `읽는 중 · ${current + 1} / ${lines.length}`;
    const next = new SpeechSynthesisUtterance(entry.text);
    next.voice = entry.voice;
    next.lang = entry.voice.lang;
    next.rate = config.rate;
    next.volume = myTurn ? 0 : 1;
    const clock = myTurn ? { entry, phase: 'speech', speechMs: 0, remainingMs: 3000, deadline: 0, startedAt: performance.now() } : null;
    roleTurn = clock;
    if (clock) { showRoleProgress(clock); speechStatus.textContent = '내 차례 · 음소거로 연습 중'; }
    utterance = next;
    next.onstart = () => { if (utterance === next && clock) clock.startedAt = performance.now(); };
    next.onend = event => {
      if (utterance !== next) return;
      utterance = null;
      if (clock && roleTurn === clock) {
        const elapsed = event?.elapsedTime;
        clock.speechMs = typeof elapsed === 'number' && Number.isFinite(elapsed) && elapsed > 0 ? elapsed * 1000 : Math.max(0, performance.now() - clock.startedAt);
        clock.phase = 'extra'; clock.deadline = performance.now() + 3000;
        speechStatus.textContent = '내 차례 · 추가 3초 연습 중'; tickRoleExtra(clock);
      } else advanceLine(entry);
    };
    next.onerror = () => {
      if (utterance === next) resetPlayback('음성 재생 중 오류가 발생했습니다.');
    };
    synth.speak(next);
  }

  function startOrResume() {
    if (state === 'idle') {
      assignVoices();
      for (const card of cards) {
        const firstVoice = card.entries[0]?.voice;
        if (firstVoice) card.lastFirstVoice = voiceKey(firstVoice);
      }
    }
    state = 'playing';
    updateControls();
    if (roleTurn?.phase === 'extra') { speechStatus.textContent = '내 차례 · 추가 3초 연습 중'; roleTurn.deadline = performance.now() + roleTurn.remainingMs; tickRoleExtra(roleTurn); return; }
    if (synth.paused) synth.resume();
    speakCurrent();
  }

  function togglePlayback() {
    if (state !== 'playing') {
      startOrResume();
      return;
    }
    const extra = roleTurn?.phase === 'extra' ? roleTurn : null;
    if (extra) extra.remainingMs = Math.max(0, extra.deadline - performance.now());
    state = 'paused'; clearRoleTurn(!!extra);
    if (extra) showRoleProgress(extra);
    utterance=null;synth.cancel();
    updateControls();
    speechStatus.textContent = '일시정지됨';
  }
  play.addEventListener('click', () => {
    if(state==='idle' && study.checks.size){const first=selectedPlaylist()[0];if(first){if(selected!==first)showDocument(first);current=0;playlistActive=true;}}
    togglePlayback();
  });
  stop.addEventListener('click', () => {
    playlistActive=false;resetPlayback('재생을 정지했습니다.');savePosition();
    requestAnimationFrame(() => document.getElementById('lesson-title')?.scrollIntoView({ block: 'start', behavior: 'instant' }));
  });
  synth?.addEventListener('voiceschanged', refreshVoices);
  window.addEventListener('pagehide', () => resetPlayback());

  function showDocument(item) {
    resetPlayback();
    selected = item;
    for (const lesson of documents) {
      lesson.button.setAttribute('aria-current', String(lesson === item));
    }
    content.replaceChildren();
    cards = [];
    lines = [];
    add(content, 'h2', item.data.title).id = 'lesson-title';
    describe(content, item.data.description);
    item.data.conversations.forEach((conversation, index) => {
      const article = add(content, 'article');
      const heading = add(article, 'h3');
      const title = conversation.title || `대화 ${conversation.id ?? index + 1}`;
      for (const part of title.split(/(<strong>[^<>]+<\/strong>)/g)) {
        if (part.startsWith('<strong>') && part.endsWith('</strong>')) {
          const emphasis = add(heading, 'strong', part.slice(8, -9));
          emphasis.style.color = '#ef4444';
          emphasis.style.fontWeight = '700';
        } else heading.append(document.createTextNode(part));
      }
      describe(article, conversation.description);
      const cast = add(article, 'p', '', 'cast muted');
      const entries = conversation.lines.map((line, lineIndex) => {
        const element = add(article, 'div', null, 'line');
        const button = add(element, 'button', line.speaker, 'speaker');
        button.type = 'button';
        const position = lines.length + lineIndex;
        button.addEventListener('click', () => {
          if (state !== 'idle' && current === position) {
            togglePlayback();
            return;
          }
          resetPlayback();
          if (button.disabled) return;
          current = position;
          startOrResume();
        });
        const dialogue = add(element, 'div');
        const english=add(dialogue,'span');english.lang='en';study.text(english,line.text,config.hideEnglish,line.keyPhrase,'영어 보기');
        const meaning=line.meaning?add(dialogue,'span',null,'meaning'):null;
        if(meaning)study.text(meaning,line.meaning,config.hideMeaning,undefined,'해석 보기');
        return { element, button, english, meaning, meaningText:line.meaning,keyPhrase:line.keyPhrase,text: line.text, speaker: line.speaker, lineNumber: lineIndex + 1 };
      });
      const speakers = [...new Set(entries.map(entry => entry.speaker))];
      cards.push({ cast, entries, speakers });
      lines.push(...entries);
    });
    study.resetRole([...new Set(lines.map(entry=>entry.speaker))]);
    const saved=study.read('html-progress-v1',{})[item.name];
    if(saved){const matches=lines.flatMap((entry,i)=>entry.text===saved.line?.text&&entry.speaker===saved.line?.speaker?[i]:[]);current=matches.length?matches.reduce((a,b)=>Math.abs(a-saved.position)<=Math.abs(b-saved.position)?a:b):Math.max(0,Math.min(Number.isInteger(saved.position)?saved.position:0,lines.length-1));}
    refreshVoices();
    window.scrollTo(0, 0);
  }

  function readDocument(data, name, modified) {
    if (typeof data?.title !== 'string' || !Array.isArray(data.conversations) ||
        !data.conversations.every(conversation => Array.isArray(conversation?.lines) &&
          conversation.lines.every(line => typeof line?.text === 'string' && typeof line.speaker === 'string'))) {
      throw new Error('대화 JSON 형식이 올바르지 않습니다.');
    }
    for(const dialogue of data.conversations)for(const line of dialogue.lines)if(line.keyPhrase!=null && !(typeof line.keyPhrase==='string'||Array.isArray(line.keyPhrase)&&line.keyPhrase.every(p=>typeof p==='string')))throw new Error('keyPhrase 형식을 확인하세요.');
    return { data, name, date: Date.parse(data.date) || modified || 0 };
  }

  async function loadDocuments(sources) {
    const version = ++loadVersion;
    loadStatus.textContent = '대화 목록을 불러오는 중입니다.';
    const results = await Promise.allSettled(sources.map(source => source.read()));
    if (version !== loadVersion) return;
    const loaded = results.filter(result => result.status === 'fulfilled').map(result => result.value);
    const failed = sources.filter((_, index) => results[index].status === 'rejected').map(source => source.name);
    if (loaded.length) {
      resetPlayback();
      documents = loaded.sort((a, b) => b.date - a.date || a.name.localeCompare(b.name));
      lessons.replaceChildren();
      for (const item of documents) {
        const row=add(lessons,'div',null,'lesson-row');const check=add(row,'input');check.type='checkbox';check.checked=study.checks.has(item.name);check.setAttribute('aria-label',`${item.data.title} 연속 재생 선택`);check.onchange=()=>{if(check.checked)study.checks.add(item.name);else study.checks.delete(item.name);study.write('html-selection-v1',[...study.checks]);study.selection();};
        item.button = add(row, 'button', item.data.title);
        if (item.date) add(item.button, 'small', dateFormat.format(item.date));
        item.button.addEventListener('click', () => {playlistActive=false;showDocument(item);});
      }
      const valid=new Set(documents.map(item=>item.name));if(!failed.length)for(const id of study.checks)if(!valid.has(id))study.checks.delete(id);study.write('html-selection-v1',[...study.checks]);
      study.selection();
      showDocument(documents[0]);
      lessonList.scrollTop = 0;
    }
    loadStatus.textContent = failed.length ? `불러오지 못한 파일: ${failed.join(', ')}` : '';
    if (!loaded.length) {
      loadStatus.textContent += ' JSON 폴더 열기를 눌러 프로젝트의 json 폴더를 선택하세요.';
    }
  }

  folder.addEventListener('change', () => {
    const sources = [...folder.files].filter(file => /\.json$/i.test(file.name)).map(file => ({
      name: file.name,
      read: async () => readDocument(JSON.parse(await file.text()), file.name, file.lastModified)
    }));
    loadDocuments(sources);
    folder.value = '';
  });

  async function loadFromServer() {
    const directory = new URL('./json/', location.href);
    let urls;
    const version = loadVersion;
    try {
      let manifest;
      try { const response=await fetch(new URL('./lessons.json',location.href),{cache:'no-cache'});if(response.ok)manifest=await response.json(); } catch {}
      if(Array.isArray(manifest)&&manifest.length){urls=manifest.map(name=>new URL(encodeURIComponent(name),directory));}
      if (!urls) {
      const index = await fetch(directory, { cache: 'no-cache' });
      if (!index.ok) throw new Error(`HTTP ${index.status}`);
      const listing = new DOMParser().parseFromString(await index.text(), 'text/html');
      const discovered = [...listing.querySelectorAll('a[href]')].map(link => new URL(link.getAttribute('href'), directory))
        .filter(url => /\.json$/i.test(url.pathname) && new URL('.', url).href === directory.href);
      urls = [...new Map(discovered.map(url => [url.pathname, url])).values()];
      if (!urls.length) throw new Error('JSON 목록이 비어 있습니다.');
      }
    } catch {
      if (version === loadVersion) {
        loadStatus.textContent = '서버에서 json 폴더 목록을 읽을 수 없습니다. JSON 폴더 열기를 사용하세요.';
      }
      return;
    }
    if (version !== loadVersion) return;
    loadDocuments(urls.map(url => {
      const name = decodeURIComponent(url.pathname.split('/').pop());
      return {
        name,
        read: async () => {
          const response = await fetch(url, { cache: 'no-cache' });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          return readDocument(await response.json(), name, Date.parse(response.headers.get('Last-Modified')));
        }
      };
    }));
  }

  if (location.protocol === 'file:') {
    // Direct file access uses a copy of the default lessons. The folder picker can load updated files.
    loadDocuments(study.defaultLessons.map(({ name, modified, data }) => ({
      name,
      read: async () => readDocument(data, name, modified)
    }))).then(() => {
      if (loadVersion === 1 && documents.length) {
        loadStatus.textContent = '기본 대화입니다. 새 파일은 JSON 폴더 열기로 불러오세요.';
      }
    });
  } else {
    loadFromServer();
  }
  refreshVoices();

  study.dialogue = { toggle() { if (!play.disabled) play.click(); }, move(direction) {
    if (!lines.length || !voices.length) return;
    if (!lines[current]?.voice) assignVoices();
    utterance = null; synth.cancel(); repeatCount = 0; clearRoleTurn();
    for (const line of lines) line.element.classList.remove('reading');
    current = (current + direction + lines.length) % lines.length; state = 'playing'; speakCurrent();
  }, stop() { if (state !== 'idle') resetPlayback(); } };
})();
