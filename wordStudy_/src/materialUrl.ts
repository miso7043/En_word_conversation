import type { StudyKind } from '../shared/learning-record';
import { appBaseUrl } from './basePath';
export function materialUrl(kind:StudyKind,id:string) {
 const query=new URLSearchParams();
 if(kind==='dialogue')query.set('lesson',id);
 else{query.set('tab',kind==='expression'?'expressions':kind==='verb-pattern'?'verb-patterns':'news');query.set(kind==='news'?'article':'material',id);}
 return `${appBaseUrl}?${query}`;
}
