import { Provider } from '@angular/core';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  ChartColumnBig,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleAlert,
  Download,
  Eye,
  FileText,
  HelpCircle,
  Inbox,
  LayoutDashboard,
  ListFilter,
  LucideIconData,
  LucideIconProvider,
  LUCIDE_ICONS,
  Menu,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  TriangleAlert,
  Upload,
  User,
  Users,
  X,
} from 'lucide-angular';

/**
 * One registry for every Lucide icon the app draws. Pages and the shared ui-*
 * layer ask for a name through <sanad-icon>, so sizes, stroke width and the
 * icon set itself stay in one place.
 *
 * Keys are the kebab-case names used in templates; Lucide itself resolves by
 * PascalCase, which is what the provider below is built with.
 */
export const SANAD_ICONS: Record<string, LucideIconData> = {
  'arrow-left': ArrowLeft,
  'arrow-right': ArrowRight,
  bell: Bell,
  'chart-column': ChartColumnBig,
  check: Check,
  'chevron-down': ChevronDown,
  'chevron-left': ChevronLeft,
  'chevron-right': ChevronRight,
  'chevron-up': ChevronUp,
  'circle-alert': CircleAlert,
  download: Download,
  eye: Eye,
  'file-text': FileText,
  'help-circle': HelpCircle,
  inbox: Inbox,
  'layout-dashboard': LayoutDashboard,
  'list-filter': ListFilter,
  menu: Menu,
  plus: Plus,
  search: Search,
  'shield-check': ShieldCheck,
  sparkles: Sparkles,
  'trash-2': Trash2,
  'triangle-alert': TriangleAlert,
  upload: Upload,
  user: User,
  users: Users,
  x: X,
};

/** PascalCase view of the registry, which is how Lucide looks icons up by name. */
function pascalCase(name: string): string {
  return name
    .split(/[-_\s]+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

const PASCAL_ICONS = Object.fromEntries(
  Object.entries(SANAD_ICONS).map(([name, icon]) => [pascalCase(name), icon]),
);

export function provideSanadIcons(): Provider[] {
  return [{ provide: LUCIDE_ICONS, multi: true, useValue: new LucideIconProvider(PASCAL_ICONS) }];
}
