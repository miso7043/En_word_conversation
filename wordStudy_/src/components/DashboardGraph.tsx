import { useEffect, useRef } from 'react';
import type { DashboardEvent } from '../../shared/dashboard';
import { chartSeries } from '../dashboard-data';

export function DashboardGraph({ title, keys, events, weekly = false }: {
  title: string; keys: string[]; events: DashboardEvent[]; weekly?: boolean;
}) {
  const series = chartSeries(keys, events, weekly);
  const max = Math.max(1, ...series.flatMap(item => item.values));
  const step = Math.max(1, Math.ceil(max / 4)), ceiling = step * 4;
  const width = Math.max(560, keys.length * 28 + 72), height = 240;
  const left = 44, right = width - 22, top = 18, bottom = height - 38;
  const x = (index: number) => keys.length > 1 ? left + index * (right - left) / (keys.length - 1) : left;
  const y = (value: number) => bottom - value / ceiling * (bottom - top);
  const chart = useRef<HTMLDivElement>(null);
  const latest = keys.at(-1);
  useEffect(() => {
    const element = chart.current;
    if (!element) return;
    const showLatest = () => { element.scrollLeft = element.scrollWidth; };
    showLatest();
    const resize = new ResizeObserver(showLatest);
    resize.observe(element);
    return () => resize.disconnect();
  }, [latest]);
  return <section className="dashboard-panel dashboard-graph" aria-label={title}>
    <h2>{title}</h2>
    <ul className="dashboard-legend" aria-label="학습 종류별 색상">{series.map(item => <li key={item.kind}>
      <span className="dashboard-legend-line" style={{ backgroundColor: item.color }} aria-hidden="true" />{item.label}
    </li>)}</ul>
    <div ref={chart} className="dashboard-chart" tabIndex={0} aria-label={`${title} 그래프, 가로로 이동할 수 있습니다`}>
      <svg viewBox={`0 0 ${width} ${height}`} style={{ minWidth: width }} role="img" aria-label={`${title}, 학습 종류별 완료 횟수`}>
        <desc>날짜별 학습 횟수를 종류별 색상의 점과 선으로 표시합니다. 자세한 값은 아래 날짜별 수치 보기 표에서 확인할 수 있습니다.</desc>
        {Array.from({ length: 5 }, (_, index) => index * step).map(value => <g key={value}>
          <line x1={left} x2={right} y1={y(value)} y2={y(value)} className="dashboard-grid-line" />
          <text x={left - 9} y={y(value) + 4} textAnchor="end">{value}</text>
        </g>)}
        {keys.map((key, index) => (index === 0 || index === keys.length - 1 || index % (weekly ? 2 : 4) === 0) && <text key={key} x={x(index)} y={height - 13} textAnchor="middle">{key.slice(5)}</text>)}
        {series.map(item => <g key={item.kind} data-chart-kind={item.kind}>
          <polyline points={item.values.map((value, index) => `${x(index)},${y(value)}`).join(' ')} fill="none" stroke={item.color} strokeWidth="2" strokeLinejoin="round" />
          {item.values.map((value, index) => <circle key={keys[index]} cx={x(index)} cy={y(value)} r="3.5" fill="var(--color-panel)" stroke={item.color} strokeWidth="2">
            <title>{keys[index]}{weekly ? ' 주' : ''} · {item.label} {value}회</title>
          </circle>)}
        </g>)}
      </svg>
    </div>
    <details><summary>날짜별 수치 보기</summary><div className="dashboard-table-scroll"><table>
      <caption className="sr-only">{title} 종류별 완료 횟수</caption>
      <thead><tr><th scope="col">{weekly ? '주 시작일' : '날짜'}</th>{series.map(item => <th key={item.kind} scope="col">{item.label}</th>)}<th scope="col">합계</th></tr></thead>
      <tbody>{keys.map((key, index) => <tr key={key}><th scope="row">{key}</th>{series.map(item => <td key={item.kind}>{item.values[index]}회</td>)}<td>{series.reduce((sum, item) => sum + item.values[index], 0)}회</td></tr>)}</tbody>
    </table></div></details>
  </section>;
}
