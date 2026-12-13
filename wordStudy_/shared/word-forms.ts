// 뉴스 표제어와 대화 자료를 연결할 때 사용하는 명사 단수·복수 후보.
export function nounForms(value: string): string[] {
  const key = value.normalize('NFKC').trim().toLowerCase().replace(/[\s_-]+/g, ' ');
  if (!/^[a-z]+$/.test(key)) return [key];
  const forms = new Set([key]);
  if (/[^aeiou]y$/.test(key)) forms.add(key.slice(0, -1) + 'ies');
  else if (/(s|x|z|ch|sh)$/.test(key)) forms.add(key + 'es');
  else forms.add(key + 's');
  if (/[^aeiou]ies$/.test(key)) forms.add(key.slice(0, -3) + 'y');
  else if (/(ches|shes|xes|zzes|sses)$/.test(key)) forms.add(key.slice(0, -2));
  else if (/s$/.test(key) && !/(ss|us|is)$/.test(key)) forms.add(key.slice(0, -1));
  return [...forms];
}
