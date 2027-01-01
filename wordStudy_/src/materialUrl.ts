import type { DashboardKind } from '../shared/dashboard';
import { appBaseUrl } from './basePath';
export function materialUrl(kind:DashboardKind,id:string) {
 const query=new URLSearchParams();
 if(kind==='dialogue'||kind==='collocation'||kind==='idiom'||kind==='proverb'||kind==='metaphor'||kind==='simile'){query.set('lesson',id);if(kind!=='dialogue')query.set('tab',kind==='collocation'?'collocations':kind==='idiom'?'idioms':kind==='metaphor'?'metaphors':kind==='simile'?'similes':'proverbs');}
 else{query.set('tab',kind==='expression'?'expressions':kind==='verb-pattern'?'verb-patterns':'news');query.set(kind==='news'?'article':'material',id);}
 return `${appBaseUrl}?${query}`;
}
