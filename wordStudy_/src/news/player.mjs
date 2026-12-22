export class Player {
  constructor(synth, createUtterance, changed) {
    this.synth = synth; this.createUtterance = createUtterance; this.changed = changed;
    this.sentences = []; this.index = 0; this.mode = 'all'; this.state = 'stopped'; this.rate = 1; this.token = 0; this.voice = null; this.voiceAllowed = () => true; this.onSentenceEnd = null; this.voiceForSentence = null; this.manual = false; this.pendingResume = false;
  }
  emit(message) { this.changed(this, message); }
  cancel() { this.pendingResume = false; this.run = (this.run || 0) + 1; this.charIndex = -1; this.token++; clearInterval(this.boundaryTimer); this.synth?.cancel(); }
  load(sentences) { this.stop(); this.manual = false; this.sentences = sentences; this.emit('재생할 문장을 선택하거나 재생 버튼을 누르세요.'); }
  setMode(mode) { this.mode = this.mode === mode ? 'none' : mode; this.emit(this.mode === 'all' ? '전체 반복 켜짐' : this.mode === 'one' ? '한 문장 반복 켜짐' : '반복 꺼짐 · 순차 재생'); }
  stop() { this.cancel(); this.changeVoice(); this.index = 0; if (this.mode === 'one' || this.mode === 'once') this.mode = 'none'; this.state = 'stopped'; this.emit('정지 · 첫 문장으로 돌아왔습니다.'); }
  click(index) { if (!this.sentences[index]) return; this.cancel(); this.index = index; this.manual = true; this.changeVoice(); this.speak(); }
  moveRepeated(direction, first = 0) {
    if (this.mode === 'one') this.move(direction, first);
  }
  move(direction, first = 0) {
    if (this.sentences.length <= first) return;
    const count = this.sentences.length - first;
    const next = this.index < first ? (direction > 0 ? first : this.sentences.length - 1)
      : first + ((this.index - first + direction) % count + count) % count;
    this.click(next);
  }
  readOne(index = this.index, repeat = false) {
    if (!this.sentences[index]) return;
    if (repeat && this.mode === 'one' && this.index === index && this.state !== 'stopped') { this.toggle(); return; }
    this.mode = repeat ? 'one' : 'once';
    this.click(index);
  }
  toggle(whole = false) {
    if (whole && (this.mode === 'one' || this.mode === 'once')) {
      this.mode = 'none';
      if (this.state === 'playing') { this.emit('현재 위치부터 순차 재생'); return; }
    }
    if (this.state === 'playing') { this.synth.pause(); this.state = 'paused'; this.emit('일시정지'); }
    else if (this.state === 'paused') { if (this.pendingResume) { this.pendingResume = false; this.speak(); } else { this.synth.resume(); this.state = 'playing'; this.emit('이어 읽는 중'); } }
    else this.speak();
  }
  changeVoice() {
    const voices = this.synth?.getVoices().filter(v => /^en(?:[-_]|$)/i.test(v.lang) && this.voiceAllowed(v)) ?? [];
    const key = v => v.voiceURI || `${v.name}:${v.lang}`;
    const alternatives = voices.filter(v => !this.voice || key(v) !== key(this.voice));
    const pool = alternatives.length ? alternatives : voices;
    this.voice = pool[Math.floor(Math.random() * pool.length)] ?? null;
  }
  speak() {
    if (!this.sentences.length) return;
    const voices = this.synth?.getVoices().filter(v => /^en(?:[-_]|$)/i.test(v.lang) && this.voiceAllowed(v)) ?? [];
    if (!voices.length) { this.state = 'stopped'; this.emit('재생할 영어 목소리가 없습니다. 학습 설정에서 목소리를 선택하거나 기기의 영어 음성을 설치해 주세요.'); return; }
    const token = ++this.token;
    const spokenIndex = this.index;
    const method = this.manual || this.mode === 'one' ? 'single' : 'continuous';
    this.manual = false;
    const sentence = this.sentences[this.index];
    const u = this.createUtterance(sentence.en);
    if (!this.voice || !voices.some(v => (v.voiceURI || `${v.name}:${v.lang}`) === (this.voice.voiceURI || `${this.voice.name}:${this.voice.lang}`))) this.changeVoice();
    const preferred = this.voiceForSentence?.(sentence, voices);
    const voice = voices.includes(preferred) ? preferred : this.voice;
    u.voice = voice; u.lang = voice.lang; u.rate = this.rate;
    this.run = (this.run || 0) + 1; this.charIndex = 0;
    let elapsed = 0, boundaries = false;
    clearInterval(this.boundaryTimer);
    u.onstart = () => {
      if (token !== this.token) return;
      this.boundaryTimer = setInterval(() => {
        if (token !== this.token || this.state !== 'playing' || boundaries) return;
        elapsed += 100;
        const words = [...u.text.matchAll(/\S+/g)];
        const word = words[Math.min(words.length - 1, Math.floor(elapsed / (350 / this.rate)))];
        if (word && word.index !== this.charIndex) { this.charIndex = word.index; this.emit(`${this.index + 1} / ${this.sentences.length} 문장 읽는 중`); }
      }, 100);
    };
    u.onboundary = event => { if (token !== this.token) return; boundaries = true; clearInterval(this.boundaryTimer); this.charIndex = event.charIndex; this.emit(`${this.index + 1} / ${this.sentences.length} 문장 읽는 중`); };
    u.onend = () => {
      if (token !== this.token) return;
      clearInterval(this.boundaryTimer);
      this.token++;
      const wasPaused = this.state === 'paused';
      this.onSentenceEnd?.(spokenIndex, method, sentence);
      if (this.mode === 'once') { this.state = 'stopped'; this.emit('한 문장 읽기 완료'); return; }
      if (this.mode === 'one') this.changeVoice();
      else {
        if (this.index + 1 < this.sentences.length) this.index++;
        else if (this.mode === 'all') { this.index = 0; this.changeVoice(); }
        else { this.index = 0; this.changeVoice(); this.state = 'stopped'; this.emit('전체 재생 완료'); return; }
      }
      if (wasPaused) { this.pendingResume = true; this.state = 'paused'; this.emit('일시정지 · 다음 문장에서 이어 듣습니다.'); }
      else this.speak();
    };
    u.onerror = () => { if (token !== this.token) return; this.token++; clearInterval(this.boundaryTimer); this.state = 'stopped'; this.emit('음성 재생에 실패했습니다. 재생 버튼으로 다시 시도하세요.'); };
    this.state = 'playing'; this.emit(`${this.index + 1} / ${this.sentences.length} 문장 읽는 중`);
    if (this.synth.paused) this.synth.resume();
    this.synth.speak(u);
  }
}
