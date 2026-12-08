import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormArray,
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Router } from '@angular/router';
import { Store } from '@ngrx/store';
import { LucideAngularModule } from 'lucide-angular';
import { TranslatePipe } from '@ngx-translate/core';
import { debounceTime } from 'rxjs';
import { CanLeaveUnsaved } from '../../../core/auth/guards';
import { FormatService } from '../../../core/format/format.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { ToastService } from '../../../core/toast/toast.service';
import { RequestsActions } from '../../../store/requests/requests.actions';
import {
  CreateRequestPayload,
  RequestPriority,
  RequestTypeMeta,
} from '../../../store/requests/models';
import { RequestsApi } from '../../../store/requests/requests.api';
import {
  selectCreateError,
  selectCreating,
  selectLastCreatedId,
} from '../../../store/requests/requests.selectors';

const DRAFT_KEY = 'sanad.wizard.draft.v1';
const STEPS = ['type', 'details', 'items', 'review'] as const;

interface WizardItemValue {
  description: string;
  quantity: number;
  unitPrice: number;
}

interface WizardValue {
  typeCode: string;
  title: string;
  description: string;
  priority: RequestPriority;
  amount: number | null;
  items: WizardItemValue[];
}
type Step = (typeof STEPS)[number];

@Component({
  selector: 'app-request-wizard-page',
  imports: [ReactiveFormsModule, TranslatePipe, LucideAngularModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './request-wizard.page.html',
  styleUrl: './request-wizard.page.scss',
})
export class RequestWizardPage implements CanLeaveUnsaved {
  private readonly fb = inject(FormBuilder);
  private readonly store = inject(Store);
  private readonly router = inject(Router);
  private readonly api = inject(RequestsApi);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  readonly i18n = inject(I18nService);
  readonly format = inject(FormatService);

  readonly steps = STEPS;
  readonly stepIndex = signal(0);
  readonly types = signal<RequestTypeMeta[]>([]);
  readonly submitting = this.store.selectSignal(selectCreating);
  readonly createError = this.store.selectSignal(selectCreateError);
  readonly lastCreatedId = this.store.selectSignal(selectLastCreatedId);
  readonly submitted = signal(false);
  readonly draftSavedAt = signal<string | null>(null);
  readonly restoredDraft = signal(false);

  readonly form = this.fb.nonNullable.group(
    {
      typeCode: ['', Validators.required],
      title: ['', [Validators.required, Validators.minLength(6)]],
      description: ['', [Validators.required, Validators.minLength(20)]],
      priority: ['Normal' as RequestPriority],
      amount: [null as number | null],
      items: this.fb.array<FormGroup>([]),
    },
    { validators: claimConsistency },
  );

  readonly currentStep = computed(() => this.steps[this.stepIndex()]);
  readonly stepNumber = computed(() => this.stepIndex() + 1);
  readonly selectedType = computed(() =>
    this.types().find((type) => type.code === this.form.controls.typeCode.value),
  );
  readonly showItems = computed(() => this.selectedType()?.requiresItems ?? false);
  readonly itemsTotal = computed(() =>
    this.items.controls.reduce((sum, control) => sum + lineTotal(control), 0),
  );

  constructor() {
    this.api.types().subscribe({
      next: (types) => this.types.set(types),
      error: () => this.types.set([]),
    });

    this.restoreDraft();

    // Autosave: the draft lives on this device, so a refresh or a wrong click never costs the form.
    this.form.valueChanges
      .pipe(debounceTime(800), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.saveDraft());

    effect(() => {
      const id = this.lastCreatedId();
      if (id && this.submitted()) {
        void this.router.navigate(['/requests', id]);
      }
    });
  }

  get items(): FormArray<FormGroup> {
    return this.form.controls.items;
  }

  addItem(): void {
    this.items.push(
      this.fb.nonNullable.group({
        description: ['', Validators.required],
        quantity: [1, [Validators.required, Validators.min(1)]],
        unitPrice: [0, [Validators.required, Validators.min(1)]],
      }),
    );
  }

  removeItem(index: number): void {
    this.items.removeAt(index);
  }

  lineTotal(control: AbstractControl): number {
    return lineTotal(control);
  }

  selectType(type: RequestTypeMeta): void {
    this.form.controls.typeCode.setValue(type.code);
    this.form.controls.typeCode.markAsTouched();
    if (type.requiresItems && this.items.length === 0) this.addItem();
  }

  isTypeSelected(code: string): boolean {
    return this.form.controls.typeCode.value === code;
  }

  next(): void {
    if (!this.stepValid()) {
      this.markStepTouched();
      return;
    }
    this.stepIndex.update((index) => Math.min(index + 1, this.steps.length - 1));
  }

  previous(): void {
    this.stepIndex.update((index) => Math.max(index - 1, 0));
  }

  goTo(index: number): void {
    if (index <= this.stepIndex() || this.stepValid()) {
      this.stepIndex.set(index);
    }
  }

  stepValid(): boolean {
    switch (this.currentStep()) {
      case 'type':
        return !!this.form.controls.typeCode.value;
      case 'details':
        return this.form.controls.title.valid && this.form.controls.description.valid;
      case 'items':
        return !this.showItems() || (this.items.length > 0 && this.items.valid && this.form.valid);
      default:
        return this.form.valid;
    }
  }

  stepComplete(index: number): boolean {
    switch (this.steps[index]) {
      case 'type':
        return !!this.form.controls.typeCode.value;
      case 'details':
        return this.form.controls.title.valid && this.form.controls.description.valid;
      case 'items':
        return !this.showItems() || this.items.valid;
      default:
        return false;
    }
  }

  submit(): void {
    if (this.form.invalid || this.submitting()) {
      this.form.markAllAsTouched();
      return;
    }
    this.submitted.set(true);
    this.store.dispatch(RequestsActions.createRequest({ payload: this.payload(true) }));
  }

  saveAsDraft(): void {
    if (!this.form.controls.title.value && !this.form.controls.typeCode.value) return;
    this.saveDraft();
    this.toast.success(this.i18n.t('wizard.draftSaved'), 'Draft saved on this device.');
  }

  discardDraft(): void {
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      /* ignore */
    }
    this.form.reset({ typeCode: '', title: '', description: '', priority: 'Normal', amount: null });
    this.items.clear();
    this.stepIndex.set(0);
    this.restoredDraft.set(false);
  }

  hasUnsavedChanges(): boolean {
    return this.form.dirty && !this.submitted();
  }

  errorFor(control: 'title' | 'description'): string {
    const field = this.form.controls[control];
    if (!field.invalid || !field.touched) return '';
    if (field.hasError('required')) return this.i18n.t('wizard.required');
    if (field.hasError('minlength')) {
      return this.i18n.t('wizard.minLength', { n: field.getError('minlength').requiredLength });
    }
    return this.i18n.t('wizard.required');
  }

  private markStepTouched(): void {
    if (this.currentStep() === 'details') {
      this.form.controls.title.markAsTouched();
      this.form.controls.description.markAsTouched();
    }
    if (this.currentStep() === 'items') this.items.markAllAsTouched();
  }

  private payload(submit: boolean): CreateRequestPayload {
    const value = this.form.getRawValue() as unknown as WizardValue;
    const title = value.title.trim();
    const description = value.description.trim();
    const isArabic = this.i18n.lang() === 'ar';

    return {
      typeCode: value.typeCode,
      titleAr: isArabic ? title : '',
      titleEn: isArabic ? '' : title,
      descriptionAr: isArabic ? description : '',
      descriptionEn: isArabic ? '' : description,
      priority: value.priority,
      amount: value.amount,
      items: value.items.map((item) => ({
        descriptionAr: isArabic ? item.description : '',
        descriptionEn: isArabic ? '' : item.description,
        quantity: Number(item.quantity),
        unitPrice: Number(item.unitPrice),
      })),
      submit,
    };
  }

  private saveDraft(): void {
    try {
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({
          value: this.form.getRawValue(),
          step: this.stepIndex(),
          at: new Date().toISOString(),
        }),
      );
      this.draftSavedAt.set(new Date().toISOString());
    } catch {
      /* storage disabled */
    }
  }

  private restoreDraft(): void {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const draft = JSON.parse(raw) as { value: WizardValue; step: number };
      if (!draft?.value) return;

      this.form.patchValue({ ...draft.value, items: [] }, { emitEvent: false });
      for (const item of draft.value.items ?? []) {
        this.items.push(
          this.fb.nonNullable.group({
            description: [item.description, Validators.required],
            quantity: [item.quantity, [Validators.required, Validators.min(1)]],
            unitPrice: [item.unitPrice, [Validators.required, Validators.min(1)]],
          }),
        );
      }
      this.form.markAsPristine();
      this.restoredDraft.set(true);
      this.toast.info(this.i18n.t('wizard.draftRestored'), 'An unfinished draft was restored.');
    } catch {
      /* ignore malformed draft */
    }
  }
}

/** Cross-field rule: a claim's total must match its lines, and it needs at least one line. */
export function claimConsistency(group: AbstractControl): ValidationErrors | null {
  const typeCode = group.get('typeCode')?.value as string;
  if (typeCode !== 'CLAIM') return null;

  const items = group.get('items') as FormArray | null;
  if (!items || items.length === 0) return { itemsRequired: true };

  const total = items.controls.reduce((sum, control) => sum + lineTotal(control), 0);
  if (total <= 0) return { totalNotPositive: true };

  const amount = Number(group.get('amount')?.value ?? 0);
  if (amount > 0 && Math.abs(amount - total) > 0.5) return { amountMismatch: { total } };

  return null;
}

export function lineTotal(control: AbstractControl): number {
  const quantity = Number(control.get('quantity')?.value ?? 0);
  const unitPrice = Number(control.get('unitPrice')?.value ?? 0);
  return quantity * unitPrice;
}
