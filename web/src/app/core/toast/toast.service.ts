import { Injectable, signal } from '@angular/core';

export type ToastTone = 'success' | 'error' | 'info';

export interface Toast {
  id: number;
  tone: ToastTone;
  messageAr: string;
  messageEn: string;
}

/** Small global notice queue. The shell renders it in an aria-live region. */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private counter = 0;
  private readonly items = signal<Toast[]>([]);
  readonly toasts = this.items.asReadonly();

  show(tone: ToastTone, messageAr: string, messageEn: string, ttl = 6000): void {
    const toast: Toast = { id: ++this.counter, tone, messageAr, messageEn };
    this.items.update((current) => [...current, toast]);
    setTimeout(() => this.dismiss(toast.id), ttl);
  }

  success(messageAr: string, messageEn: string): void {
    this.show('success', messageAr, messageEn);
  }

  error(messageAr: string, messageEn: string): void {
    this.show('error', messageAr, messageEn, 8000);
  }

  info(messageAr: string, messageEn: string): void {
    this.show('info', messageAr, messageEn);
  }

  dismiss(id: number): void {
    this.items.update((current) => current.filter((toast) => toast.id !== id));
  }
}
