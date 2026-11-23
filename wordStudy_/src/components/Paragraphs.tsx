export function Paragraphs({ values }: { values: string[] }) {
  return values.map((value, index) => <p key={index} className="mb-2 leading-relaxed text-slate-300">{value}</p>);
}
