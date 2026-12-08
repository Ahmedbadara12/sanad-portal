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
  LucideIconProvider,
  LUCIDE_ICONS,
  Menu,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  TriangleAlert,
  Upload,
  User,
  Users,
  X,
} from 'lucide-angular';

/**
 * One registry for every Lucide icon the app uses, provided once in app.config.
 * Components import LucideAngularModule and render <lucide-icon name="...">, so
 * sizes and stroke width stay in one place (see the .ui-icon rules in styles.scss).
 */
export const SANAD_ICONS = {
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
  'trash-2': Trash2,
  'triangle-alert': TriangleAlert,
  upload: Upload,
  user: User,
  users: Users,
  x: X,
} as const;

export function provideSanadIcons(): Provider[] {
  return [{ provide: LUCIDE_ICONS, multi: true, useValue: new LucideIconProvider(SANAD_ICONS) }];
}
