import { FormArray, FormControl, FormGroup } from '@angular/forms';
import { describe, expect, it } from 'vitest';
import { claimConsistency, lineTotal } from './request-wizard.page';

function claimForm(
  typeCode: string,
  amount: number | null,
  lines: { quantity: number; unitPrice: number }[],
): FormGroup {
  return new FormGroup({
    typeCode: new FormControl(typeCode),
    amount: new FormControl(amount),
    items: new FormArray(
      lines.map(
        (line) =>
          new FormGroup({
            description: new FormControl('line'),
            quantity: new FormControl(line.quantity),
            unitPrice: new FormControl(line.unitPrice),
          }),
      ),
    ),
  });
}

describe('claimConsistency (cross-field validator)', () => {
  it('ignores request types that do not carry line items', () => {
    expect(claimConsistency(claimForm('LEAVE', null, []))).toBeNull();
  });

  it('requires at least one line on a claim', () => {
    expect(claimConsistency(claimForm('CLAIM', 100, []))).toEqual({ itemsRequired: true });
  });

  it('rejects a claim whose lines add up to zero', () => {
    expect(claimConsistency(claimForm('CLAIM', 100, [{ quantity: 1, unitPrice: 0 }]))).toEqual({
      totalNotPositive: true,
    });
  });

  it('rejects a total that does not match the lines, and reports the real total', () => {
    const errors = claimConsistency(
      claimForm('CLAIM', 900, [
        { quantity: 2, unitPrice: 150 },
        { quantity: 1, unitPrice: 200 },
      ]),
    );

    expect(errors).toEqual({ amountMismatch: { total: 500 } });
  });

  it('accepts a claim whose total matches within rounding', () => {
    expect(
      claimConsistency(
        claimForm('CLAIM', 500.4, [
          { quantity: 2, unitPrice: 150 },
          { quantity: 1, unitPrice: 200 },
        ]),
      ),
    ).toBeNull();
  });

  it('treats an empty amount as "use the line total"', () => {
    expect(claimConsistency(claimForm('CLAIM', null, [{ quantity: 3, unitPrice: 40 }]))).toBeNull();
  });

  it('multiplies quantity by unit price per line', () => {
    const form = claimForm('CLAIM', null, [{ quantity: 3, unitPrice: 40 }]);
    expect(lineTotal((form.get('items') as FormArray).at(0))).toBe(120);
  });
});
