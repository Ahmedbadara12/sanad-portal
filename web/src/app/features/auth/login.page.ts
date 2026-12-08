import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ApiError, normalizeError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { SanadIcon } from '../../shared/ui/icon';

interface DemoAccount {
  email: string;
  password: string;
  labelKey: string;
  role: string;
}

@Component({
  selector: 'app-login-page',
  imports: [ReactiveFormsModule, TranslatePipe, SanadIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './login.page.html',
})
export class LoginPage {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly i18n = inject(I18nService);

  readonly submitting = signal(false);
  readonly error = signal<ApiError | null>(null);
  readonly showPassword = signal(false);
  /** After a few seconds of waiting we explain the free-tier cold start instead of spinning silently. */
  readonly slow = signal(false);

  readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });

  readonly demoAccounts: DemoAccount[] = [
    {
      email: 'ahmed@sanad.demo',
      password: 'Sanad!2026',
      labelKey: 'auth.demoRequester',
      role: 'Requester',
    },
    {
      email: 'sara@sanad.demo',
      password: 'Sanad!2026',
      labelKey: 'auth.demoOfficer',
      role: 'Officer',
    },
    {
      email: 'admin@sanad.demo',
      password: 'Sanad!2026',
      labelKey: 'auth.demoAdmin',
      role: 'Admin',
    },
  ];

  readonly errorMessage = computed(() => {
    const error = this.error();
    if (!error) return '';
    return this.i18n.lang() === 'ar' ? error.messageAr : error.messageEn;
  });

  useDemo(account: DemoAccount): void {
    this.form.setValue({ email: account.email, password: account.password });
    this.error.set(null);
  }

  submit(): void {
    if (this.submitting()) return;

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.submitting.set(true);
    this.error.set(null);
    this.slow.set(false);
    const timer = setTimeout(() => this.slow.set(true), 4000);

    this.auth.login(this.form.getRawValue()).subscribe({
      next: () => {
        clearTimeout(timer);
        this.submitting.set(false);
        const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl') ?? '/dashboard';
        void this.router.navigateByUrl(returnUrl);
      },
      error: (error: unknown) => {
        clearTimeout(timer);
        this.submitting.set(false);
        this.error.set(normalizeError(error));
      },
    });
  }
}
