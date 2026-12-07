import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/**
 * Password rule shared by the profile and the wizard: at least 8 characters, one letter,
 * one digit. Returns the specific failure so the template can explain it.
 */
export const passwordStrength: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null => {
  const value = String(control.value ?? '');
  if (!value) return null;
  if (value.length < 8) return { passwordLength: true };
  if (!/[A-Za-z\u0600-\u06FF]/.test(value)) return { passwordLetter: true };
  if (!/\d/.test(value)) return { passwordDigit: true };
  return null;
};

/** Cross-field match: confirms `confirm` equals `source` and revalidates when the source changes. */
export function fieldsMatch(source: string, confirm: string): ValidatorFn {
  return (group: AbstractControl): ValidationErrors | null => {
    const a = group.get(source);
    const b = group.get(confirm);
    if (!a || !b) return null;
    return a.value === b.value ? null : { fieldsMismatch: true };
  };
}
