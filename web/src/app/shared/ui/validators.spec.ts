import { FormControl, FormGroup } from '@angular/forms';
import { fieldsMatch, passwordStrength } from './validators';

describe('passwordStrength', () => {
  const check = (value: string) => passwordStrength(new FormControl(value));

  it('accepts an empty value so "required" owns that message', () => {
    expect(check('')).toBeNull();
  });

  it('rejects anything shorter than 8 characters', () => {
    expect(check('Ab1')).toEqual({ passwordLength: true });
  });

  it('requires at least one letter', () => {
    expect(check('12345678')).toEqual({ passwordLetter: true });
  });

  it('requires at least one digit', () => {
    expect(check('abcdefgh')).toEqual({ passwordDigit: true });
  });

  it('accepts a mixed password, Arabic letters included', () => {
    expect(check('Sanad!2026')).toBeNull();
    expect(check('كلمةمرور1')).toBeNull();
  });
});

describe('fieldsMatch', () => {
  const build = (a: string, b: string) =>
    new FormGroup(
      { newPassword: new FormControl(a), confirmPassword: new FormControl(b) },
      { validators: fieldsMatch('newPassword', 'confirmPassword') },
    );

  it('passes when both fields agree', () => {
    expect(build('Sanad!2026', 'Sanad!2026').hasError('fieldsMismatch')).toBe(false);
  });

  it('fails when they differ', () => {
    expect(build('Sanad!2026', 'Sanad!2027').hasError('fieldsMismatch')).toBe(true);
  });
});
