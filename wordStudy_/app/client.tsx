"use client";
import StudyApp from '../src/StudyApp';
import type { InitialStudyData } from '../src/types';
// Client Component도 초기 요청에서는 서버 HTML을 생성하고 브라우저에서 hydrate한다.
export default function Client({ initial = {} }: { initial?: InitialStudyData }) { return <StudyApp initial={initial} />; }
