import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../auth/auth.service';

type Chord = 'g' | null;

/**
 * Global keyboard shortcuts, kept deliberately small and safe: nothing fires while the person is
 * typing, every chord needs a second key, and each one only navigates somewhere they could click.
 */
@Injectable({ providedIn: 'root' })
export class ShortcutService {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);

  /** True while a G chord is waiting for its second key, so the UI can hint at it. */
  readonly chordPending = signal(false);
  private chord: Chord = null;
  private chordTimer: ReturnType<typeof setTimeout> | null = null;
  private started = false;

  start(): void {
    if (this.started) return;
    this.started = true;
    document.addEventListener('keydown', (event) => this.onKeyDown(event));
  }

  private onKeyDown(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    if (this.isTyping(event.target)) return;

    const key = event.key.toLowerCase();

    if (this.chord === 'g') {
      this.clearChord();
      const target = this.gotoFor(key);
      if (target) {
        event.preventDefault();
        void this.router.navigate([target]);
      }
      return;
    }

    if (key === 'g') {
      this.chord = 'g';
      this.chordPending.set(true);
      this.chordTimer = setTimeout(() => this.clearChord(), 1200);
      return;
    }

    if (key === '?') {
      event.preventDefault();
      void this.router.navigate(['/help']);
      return;
    }

    if (key === 'n' && this.canCreate()) {
      event.preventDefault();
      void this.router.navigate(['/requests/new']);
    }
  }

  private gotoFor(key: string): string | null {
    switch (key) {
      case 'd':
        return '/dashboard';
      case 'r':
        return '/requests';
      case 'n':
        return '/notifications';
      case 'u':
        return this.auth.role() === 'Requester' ? null : '/users';
      case 'a':
        return this.auth.role() === 'Requester' ? null : '/audit';
      default:
        return null;
    }
  }

  private canCreate(): boolean {
    return this.auth.role() === 'Requester' || this.auth.role() === 'Admin';
  }

  private isTyping(target: EventTarget | null): boolean {
    const element = target as HTMLElement | null;
    if (!element) return false;
    const tag = element.tagName;
    return (
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      element.isContentEditable === true
    );
  }

  private clearChord(): void {
    this.chord = null;
    this.chordPending.set(false);
    if (this.chordTimer) {
      clearTimeout(this.chordTimer);
      this.chordTimer = null;
    }
  }
}
