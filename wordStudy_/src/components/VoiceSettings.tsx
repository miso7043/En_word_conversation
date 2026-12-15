import { useEffect, useState } from 'react';
import type { Settings } from '../study';
import { availableVoices, isVoiceSelected, voiceKey } from '../playback/voices';

export function VoiceSettings({ settings, change, dialogue }: {
  settings: Settings; change: (next: Settings) => void; dialogue: boolean;
}) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const synth = window.speechSynthesis;
    const refresh = () => {
      const candidates = dialogue ? availableVoices(synth)
        : (synth?.getVoices() ?? []).filter(voice => /^en(?:[-_]|$)/i.test(voice.lang));
      setVoices([...new Map(candidates.map(voice => [voiceKey(voice), voice])).values()]);
      setReady(true);
    };
    refresh();
    synth?.addEventListener('voiceschanged', refresh);
    return () => synth?.removeEventListener('voiceschanged', refresh);
  }, [dialogue]);
  const excluded = settings.excludedVoiceKeys ?? [];
  const selectedCount = voices.filter(voice => isVoiceSelected(voice, excluded)).length;
  function selectAll(checked: boolean) {
    const next = new Set(excluded);
    for (const voice of voices) {
      if (checked) next.delete(voiceKey(voice));
      else next.add(voiceKey(voice));
    }
    change({ ...settings, excludedVoiceKeys: [...next] });
  }
  return <fieldset className="min-w-0 border-t border-edge pt-4">
    <legend className="px-1 font-medium">사용할 영어 목소리</legend>
    <p className="mb-2 text-xs text-slate-400">선택한 목소리를 무작위로 사용합니다. 선택은 이 브라우저에 저장됩니다.</p>
    {voices.length > 0 ? <>
      <label className="mb-2 flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" checked={selectedCount === voices.length}
          ref={input => { if (input) input.indeterminate = selectedCount > 0 && selectedCount < voices.length; }}
          onChange={event => selectAll(event.target.checked)} />
        목소리 전체 선택 ({selectedCount}/{voices.length})
      </label>
      <div className="max-h-56 space-y-1 overflow-y-auto p-1">
        {voices.map(voice => <label key={voiceKey(voice)} className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" className="shrink-0" checked={isVoiceSelected(voice, excluded)}
            onChange={event => {
              const next = new Set(excluded);
              if (event.target.checked) next.delete(voiceKey(voice));
              else next.add(voiceKey(voice));
              change({ ...settings, excludedVoiceKeys: [...next] });
            }} />
          <span className="min-w-0 break-words">{voice.name} <span className="text-slate-400">({voice.lang})</span></span>
        </label>)}
      </div>
      {!selectedCount && <p role="status" className="mt-2 text-sm text-amber-300">재생하려면 목소리를 하나 이상 선택해 주세요.</p>}
    </> : <p role="status" className="text-sm text-slate-400">{ready ? '사용 가능한 영어 목소리가 없습니다. 기기의 영어 음성 설정을 확인해 주세요.' : '목소리 목록을 불러오는 중입니다.'}</p>}
  </fieldset>;
}
