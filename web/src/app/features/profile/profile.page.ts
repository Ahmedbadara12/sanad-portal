import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ApiError } from '../../core/api/api-error';
import { AuthApi } from '../../core/auth/auth.api';
import { AuthService } from '../../core/auth/auth.service';
import { FormatService } from '../../core/format/format.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { ToastService } from '../../core/toast/toast.service';
import { fieldsMatch, passwordStrength } from '../../shared/ui/validators';
import { SanadIcon } from '../../shared/ui/icon';

/**
 * Account settings: the facts the server owns (identity, role, tenant), the two things the
 * user may change (names, password), and the two local preferences (language, session).
 */
@Component({
  selector: 'app-profile-page',
  imports: [ReactiveFormsModule, TranslatePipe, SanadIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './profile.page.html',
})
export class ProfilePage {
  private readonly authApi = inject(AuthApi);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);

  readonly i18n = inject(I18nService);
  readonly format = inject(FormatService);
  private readonly toast = inject(ToastService);

  readonly user = this.auth.user;
  readonly loading = signal(false);
  readonly loadError = signal<ApiError | null>(null);
  readonly savingProfile = signal(false);
  readonly savingPassword = signal(false);
  readonly profileError = signal<ApiError | null>(null);
  readonly passwordError = signal<ApiError | null>(null);

  readonly initials = computed(() => {
    const name = this.i18n.lang() === 'ar' ? this.user()?.fullNameAr : this.user()?.fullNameEn;
    if (!name) return '؟';
    return name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0))
      .join('');
  });

  readonly displayName = computed(() => {
    const user = this.user();
    if (!user) return '';
    return this.i18n.lang() === 'ar' ? user.fullNameAr : user.fullNameEn;
  });

  readonly tenantName = computed(() => {
    const tenant = this.user()?.tenant;
    if (!tenant) return '';
    return this.i18n.lang() === 'ar' ? tenant.nameAr : tenant.nameEn;
  });

  /** When the current access token stops working; after that the app refreshes silently. */
  readonly sessionExpiry = computed(() => {
    const session = this.auth.session();
    if (!session) return null;
    return new Date(session.obtainedAt + session.expiresIn * 1000);
  });

  readonly profileForm = this.fb.nonNullable.group({
    fullNameAr: [
      this.user()?.fullNameAr ?? '',
      [Validators.required, Validators.minLength(3), Validators.maxLength(80)],
    ],
    fullNameEn: [
      this.user()?.fullNameEn ?? '',
      [Validators.required, Validators.minLength(3), Validators.maxLength(80)],
    ],
  });

  readonly passwordForm = this.fb.nonNullable.group(
    {
      currentPassword: ['', [Validators.required]],
      newPassword: ['', [Validators.required, passwordStrength]],
      confirmPassword: ['', [Validators.required]],
    },
    { validators: fieldsMatch('newPassword', 'confirmPassword') },
  );

  constructor() {
    this.refresh();
  }

  /** Re-reads the profile so the page shows server truth, not a cached name. */
  refresh(): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.authApi.me().subscribe({
      next: (user) => {
        this.auth.updateUser(user);
        this.profileForm.reset({ fullNameAr: user.fullNameAr, fullNameEn: user.fullNameEn });
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loadError.set(error as ApiError);
        this.loading.set(false);
      },
    });
  }

  saveProfile(): void {
    this.profileError.set(null);
    if (this.profileForm.invalid) {
      this.profileForm.markAllAsTouched();
      return;
    }
    this.savingProfile.set(true);
    const { fullNameAr, fullNameEn } = this.profileForm.getRawValue();
    this.authApi.updateProfile({ fullNameAr, fullNameEn }).subscribe({
      next: (user) => {
        this.auth.updateUser(user);
        this.profileForm.markAsPristine();
        this.savingProfile.set(false);
        this.toast.success('تم تحديث الاسم.', 'Your name was updated.');
      },
      error: (error: unknown) => {
        this.profileError.set(error as ApiError);
        this.savingProfile.set(false);
      },
    });
  }

  changePassword(): void {
    this.passwordError.set(null);
    if (this.passwordForm.invalid) {
      this.passwordForm.markAllAsTouched();
      return;
    }
    this.savingPassword.set(true);
    const { currentPassword, newPassword } = this.passwordForm.getRawValue();
    this.authApi.changePassword({ currentPassword, newPassword }).subscribe({
      next: () => {
        this.passwordForm.reset({ currentPassword: '', newPassword: '', confirmPassword: '' });
        this.savingPassword.set(false);
        this.toast.success(
          'تم تغيير كلمة المرور وتسجيل الخروج من الأجهزة الأخرى.',
          'Password changed. Other devices were signed out.',
        );
      },
      error: (error: unknown) => {
        this.passwordError.set(error as ApiError);
        this.savingPassword.set(false);
      },
    });
  }

  setLang(lang: 'ar' | 'en'): void {
    this.i18n.set(lang);
  }

  signOut(): void {
    this.auth.clear();
  }

  message(error: ApiError | null): string {
    if (!error) return '';
    return this.i18n.lang() === 'ar' ? error.messageAr : error.messageEn;
  }

  showError(control: string, kind: string): boolean {
    const c = this.profileForm.get(control);
    return !!c && c.touched && c.hasError(kind);
  }

  showPasswordError(control: string, kind: string): boolean {
    const c = this.passwordForm.get(control);
    if (kind === 'mismatch')
      return this.passwordForm.touched && this.passwordForm.hasError('fieldsMismatch');
    return !!c && c.touched && c.hasError(kind);
  }
}
