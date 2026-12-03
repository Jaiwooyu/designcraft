import { FileText, FolderOpen, History, LayoutDashboard, ShieldCheck } from 'lucide-react';
import type { Route, View } from '@/types/navigation';

export const views = [
  ['desk', '편집실', LayoutDashboard],
  ['articles', '원고 보관함', FileText],
  ['library', '자료', FolderOpen],
  ['policy', '편집 규칙', ShieldCheck],
  ['history', '작업 기록', History],
] as const;

export function routeFromHash(): Route {
  const path = window.location.hash.replace(/^#\/?/, '').split('/');
  if (path[0] === 'jobs' && /^[\da-f-]{32,36}$/i.test(path[1] || ''))
    return { view: 'job', id: path[1] };
  if (path[0] === 'profile') return { view: 'profile' };
  return { view: views.some((v) => v[0] === path[0]) ? (path[0] as View) : 'desk' };
}
