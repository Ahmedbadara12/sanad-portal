import { ar } from './ar';
import { en } from './en';

export type Lang = 'ar' | 'en';

export const TRANSLATIONS: Record<Lang, Record<string, string>> = { ar, en };
export const DEFAULT_LANG: Lang = 'ar';
