// 문장읽기와 화면 탭 전환. 대화 중지는 window.study.dialogue 경계를 사용한다.
  {
    const input = document.querySelector('#reader-text');
    input.value=window.study.read('html-reader-text-v1','');
    input.addEventListener('input',()=>window.study.write('html-reader-text-v1',input.value));
    const play = document.querySelector('#reader-play');
    const stop = document.querySelector('#reader-stop');
    const status = document.querySelector('#reader-status');
    const repeat = document.querySelector('#reader-repeat');
    const synth = window.speechSynthesis;
    let active = null;
    let paused = false, sentenceIndex = 0;
    const sentences = () => input.value.split(/\r?\n/).flatMap(line => Array.from(new Intl.Segmenter('en', { granularity: 'sentence' }).segment(line), part => part.segment.trim()).filter(Boolean));
    let previousVoice = '';

    const voiceKey = voice => voice.voiceURI || `${voice.name}:${voice.lang}`;

    function englishVoices() {
      const voices = new Map();
      for (const voice of synth?.getVoices() ?? []) {
        if (/^en(?:[-_]|$)/i.test(voice.lang)) voices.set(voiceKey(voice), voice);
      }
      return [...voices.values()];
    }

    function refresh() {
      const count = englishVoices().length;
      play.disabled = !count || !input.value.trim();
      if (active) return;
      status.textContent = !synth ? '이 브라우저는 음성 재생을 지원하지 않습니다.'
        : count ? `사용 가능한 영어 목소리 ${count}개 · 재생할 때 무작위로 선택합니다.`
        : '사용 가능한 영어 목소리가 아직 없습니다.';
    }

    function cancel() {
      if (active) {
        active = null;
        synth.cancel();
      }
      paused = false;
      stop.disabled = true;window.study.play(false);
    }

    function speakText(text, voices) {
      const alternatives = voices.filter(voice => voiceKey(voice) !== previousVoice);
      const pool = alternatives.length ? alternatives : voices;
      const voice = pool[Math.floor(Math.random() * pool.length)];
      previousVoice = voiceKey(voice);

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.voice = voice;
      utterance.lang = voice.lang.replaceAll('_', '-');
      utterance.rate = window.study.settings.rate;
      window.study.play(true);
      active = utterance;
      stop.disabled = false;
      const label = `${voice.name} (${voice.lang})`;
      status.textContent = `재생 중 · ${label}`;

      function finish(message) {
        if (active !== utterance) return;
        active = null;
        stop.disabled = true;window.study.play(false);
        status.textContent = `${message} · ${label}`;
      }

      utterance.onend = () => {
        if (active !== utterance) return;
        if (sentenceIndex + 1 < sentences().length) { sentenceIndex++; speakText(sentences()[sentenceIndex], voices); }
        else if (repeat.checked) { sentenceIndex = 0; speakText(sentences()[0], voices); }
        else finish('재생 완료');
      };
      utterance.onerror = () => finish('음성 재생 중 오류가 발생했습니다');
      if (synth.paused) synth.resume();
      synth.speak(utterance);
    }

    play.addEventListener('click', () => {
      const text = input.value.trim();
      const voices = englishVoices();
      if (!text || !voices.length) {
        refresh();
        return;
      }
      cancel();
      sentenceIndex = 0;
      speakText(sentences()[0], voices);
    });

    stop.addEventListener('click', () => {
      cancel();
      status.textContent = '재생을 정지했습니다.';
    });
    window.study.reader = {
      stop() { stop.click(); },
      toggle() {
        if (!active) { play.click(); return; }
        paused = !paused;
        if (paused) synth.pause(); else synth.resume();
        status.textContent = paused ? '일시정지됨' : '재생 중';
      },
      move(direction) {
        const parts = sentences(), voices = englishVoices();
        if (!parts.length || !voices.length) return;
        sentenceIndex = (sentenceIndex + direction + parts.length) % parts.length;
        cancel(); speakText(parts[sentenceIndex], voices);
      },
    };
    input.addEventListener('input', refresh);
    synth?.addEventListener('voiceschanged', refresh);
    window.addEventListener('pagehide', cancel);

    const tabs = [...document.querySelectorAll('.study-tabs [role="tab"]')];
    let selectedTab = tabs[0];
    function selectTab(tab) {
      if (tab === selectedTab) return;
      if (selectedTab === tabs[0]) window.study.dialogue.stop();
      if (selectedTab === tabs[1]) {
        cancel();
        refresh();
      }
      selectedTab = tab;
      for (const item of tabs) {
        const selected = item === tab;
        item.setAttribute('aria-selected', String(selected));
        item.tabIndex = selected ? 0 : -1;
        document.getElementById(item.getAttribute('aria-controls')).hidden = !selected;
      }
      window.scrollTo(0, 0);
    }

    for (const [index, tab] of tabs.entries()) {
      tab.addEventListener('click', () => selectTab(tab));
      tab.addEventListener('keydown', event => {
        const nextIndex = { ArrowLeft: 1 - index, ArrowRight: 1 - index, Home: 0, End: 1 }[event.key];
        if (nextIndex === undefined) return;
        event.preventDefault();
        selectTab(tabs[nextIndex]);
        tabs[nextIndex].focus();
      });
    }
    refresh();
  }
