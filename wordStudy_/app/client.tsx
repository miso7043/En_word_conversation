"use client";
import dynamic from 'next/dynamic';
const StudyApp = dynamic(() => import('../src/StudyApp'), { ssr: false });
export default function Client() { return <StudyApp />; }
