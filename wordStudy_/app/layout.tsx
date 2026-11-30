import type { ReactNode } from 'react';
import '../src/style.css';
export const metadata = { title: '영어 학습', description: '영어 대화·문장·뉴스 학습' };
export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="ko"><body>{children}</body></html>;
}
