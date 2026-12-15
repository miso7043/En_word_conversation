import type { Lesson } from '../../shared/lesson';
import type { VoiceAssignments } from './types';

const locales = ['en-us', 'en-ca', 'en-gb', 'en-au', 'en-in'];
const childVoice = /\b(?:child(?:ren)?|kid(?:s)?|junior|teen(?:ager)?|boy|girl|zippy|bahh|boing|bubbles|jester|good news|bad news|superstar)\b/i;
const locale = (voice: SpeechSynthesisVoice) => voice.lang.replaceAll('_', '-').toLowerCase();
export const voiceKey = (voice: SpeechSynthesisVoice) => `${locale(voice)}:${voice.voiceURI || voice.name}`;
const isEligibleVoice = (voice: SpeechSynthesisVoice) => locales.includes(locale(voice)) && !childVoice.test(voice.name);

export function isVoiceSelected(voice: SpeechSynthesisVoice, excludedVoiceKeys: string[] = []) {
  return !excludedVoiceKeys.includes(voiceKey(voice));
}

export function availableVoices(synth: SpeechSynthesis | undefined, excludedVoiceKeys: string[] = []) {
  const found = new Map<string, SpeechSynthesisVoice>();
  for (const voice of synth?.getVoices() ?? []) {
    if (isEligibleVoice(voice) && isVoiceSelected(voice, excludedVoiceKeys) && !found.has(voiceKey(voice))) found.set(voiceKey(voice), voice);
  }
  return [...found.values()];
}

function shuffle<T>(items: T[]): T[] {
  for (let index = items.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [items[index], items[other]] = [items[other], items[index]];
  }
  return items;
}

export function assignVoices(lesson: Lesson, voices: SpeechSynthesisVoice[], previous: string[]) {
  return lesson.conversations.map((dialogue, index) => {
    const regions = locales.map(region => shuffle(voices.filter(voice => locale(voice) === region)));
    const pool: SpeechSynthesisVoice[] = [];
    while (regions.some(region => region.length)) {
      for (const region of shuffle(regions)) {
        const voice = region.pop();
        if (voice) pool.push(voice);
      }
    }
    if (pool.length > 1 && voiceKey(pool[0]) === previous[index]) {
      [pool[0], pool[1]] = [pool[1], pool[0]];
    }
    const speakers = [...new Set(dialogue.lines.map(line => line.speaker))];
    return new Map(speakers.map((speaker, offset) => [speaker, pool[offset % pool.length]]));
  });
}

export function changeConversationVoices(assignments: VoiceAssignments, group: number, pool: SpeechSynthesisVoice[]) {
  shuffle(pool);
  const shift = pool.length > 1 ? 1 + Math.floor(Math.random() * (pool.length - 1)) : 0;
  const nextGroup = new Map([...assignments[group]].map(([speaker, lastVoice], offset) => {
    const previousIndex = pool.findIndex(voice => voiceKey(voice) === voiceKey(lastVoice));
    return [speaker, pool[((previousIndex < 0 ? offset : previousIndex) + shift) % pool.length]];
  }));
  return assignments.map((voices, index) => index === group ? nextGroup : voices);
}

export function changeLineVoice(assignments: VoiceAssignments, group: number, speaker: string, pool: SpeechSynthesisVoice[]) {
  const lastVoice = assignments[group].get(speaker);
  const alternatives = pool.filter(voice => !lastVoice || voiceKey(voice) !== voiceKey(lastVoice));
  const choices = alternatives.length ? alternatives : pool;
  const nextVoice = choices[Math.floor(Math.random() * choices.length)];
  return assignments.map((voices, index) => index === group ? new Map(voices).set(speaker, nextVoice) : voices);
}
