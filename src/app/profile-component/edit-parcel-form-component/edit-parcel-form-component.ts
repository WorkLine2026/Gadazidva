import {
  Component, ElementRef, EventEmitter, HostListener, Inject, Input, OnInit, Output,
  PLATFORM_ID, ChangeDetectorRef
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import {
  AbstractControl, FormBuilder, FormGroup, ReactiveFormsModule, ValidationErrors, Validators
} from '@angular/forms';
import { ParcelService, ParcelRequest } from '../../services/Parcel.service';

@Component({
  selector: 'app-edit-parcel-form',
  templateUrl: './edit-parcel-form-component.html',
  styleUrls: ['./edit-parcel-form-component.scss'],
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule]
})
export class EditParcelFormComponent implements OnInit {
  /** რედაქტირებადი განცხადება */
  @Input({ required: true }) parcel!: Partial<ParcelRequest> & { _id?: string };

  /** წარმატებით შენახვის შემდეგ — განახლებული განცხადება */
  @Output() saved = new EventEmitter<ParcelRequest>();
  @Output() cancelled = new EventEmitter<void>();

  form!: FormGroup;
  isSaving = false;
  errorMessage: string | null = null;

  readonly cities: string[];
  readonly minDate: string;
  private originalShipDate = '';

  constructor(
    private fb: FormBuilder,
    private parcelService: ParcelService,
    private cdr: ChangeDetectorRef,
    private host: ElementRef<HTMLElement>,
    @Inject(PLATFORM_ID) private platformId: Object
  ) {
    this.cities = [...this.parcelService.GEORGIAN_CITIES_AND_TOWNS]
      .filter(c => c !== 'gulripshi');
    this.minDate = this.toDateInput(new Date().toISOString());
  }

  ngOnInit(): void {
    this.originalShipDate = this.toDateInput(this.parcel.shipDate);

    this.form = this.fb.group(
      {
        from: [this.parcel.from ?? '', [Validators.required]],
        to: [this.parcel.to ?? '', [Validators.required]],
        shipDate: [this.originalShipDate, [Validators.required, this.shipDateValidator.bind(this)]],
        weight: [this.parcel.weight ?? null, [Validators.required, this.weightValidator]],
        value: [this.parcel.value ?? null, [Validators.required, this.valueValidator]],
        senderPhone: [this.parcel.senderPhone ?? '', [Validators.required, this.phoneValidator.bind(this)]],
        recipientPhone: [this.parcel.recipientPhone ?? '', [Validators.required, this.phoneValidator.bind(this)]],
        description: [this.parcel.description ?? '', [Validators.maxLength(500)]],
        notes: [this.parcel.notes ?? '', [Validators.maxLength(500)]]
      },
      { validators: [this.routeValidator] }
    );

    if (isPlatformBrowser(this.platformId)) {
      setTimeout(() => this.host.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.cancel();
  }

  // ============================================================
  // ვალიდატორები (იგივე წესები, რაც ParcelService-ში)
  // ============================================================
  /** წარსული თარიღი დაშვებულია მხოლოდ თუ თარიღი არ შეცვლილა */
  private shipDateValidator(c: AbstractControl): ValidationErrors | null {
    const v = String(c.value || '');
    if (!v) return { required: true };
    if (v === this.originalShipDate) return null;
    return this.parcelService.isValidShipDate(v) ? null : { shipDate: true };
  }

  private weightValidator = (c: AbstractControl): ValidationErrors | null => {
    const n = Number(c.value);
    return Number.isFinite(n) && n >= 0.1 && n <= 300 ? null : { weight: true };
  };

  private valueValidator = (c: AbstractControl): ValidationErrors | null => {
    const n = Number(c.value);
    return Number.isFinite(n) && n >= 1 && n <= 1000000 ? null : { value: true };
  };

  private phoneValidator(c: AbstractControl): ValidationErrors | null {
    return this.parcelService.isValidPhone(String(c.value || '')) ? null : { phone: true };
  }

  private routeValidator = (group: AbstractControl): ValidationErrors | null => {
    const from = group.get('from')?.value;
    const to = group.get('to')?.value;
    return from && to && from === to ? { sameRoute: true } : null;
  };

  isInvalid(name: string): boolean {
    const c = this.form.get(name);
    return !!(c && c.invalid && (c.dirty || c.touched));
  }

  // ============================================================
  // შენახვა / გაუქმება
  // ============================================================
  save(): void {
    if (this.isSaving) return;

    if (this.form.invalid) {
      Object.values(this.form.controls).forEach(c => c.markAsTouched());
      return;
    }
    if (!this.parcel._id) return;

    const v = this.form.getRawValue();

    const payload: Partial<ParcelRequest> = {
      from: v.from,
      to: v.to,
      shipDate: v.shipDate === this.originalShipDate
        ? (this.parcel.shipDate as string)
        : v.shipDate,
      weight: Number(v.weight),
      value: Number(v.value),
      senderPhone: String(v.senderPhone).trim(),
      recipientPhone: String(v.recipientPhone).trim(),
      description: (v.description || '').trim(),
      notes: (v.notes || '').trim()
    };

    this.errorMessage = null;
    this.isSaving = true;
    this.cdr.detectChanges();

    this.parcelService.updateParcelRequest(this.parcel._id, payload).subscribe({
      next: (res) => {
        this.isSaving = false;
        if (res.success) {
          this.saved.emit({ ...(this.parcel as ParcelRequest), ...payload, ...(res.data || {}) } as ParcelRequest);
        } else {
          this.errorMessage = res.message ?? 'ცვლილებები ვერ შენახდა';
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isSaving = false;
        this.errorMessage = err?.error?.message || err?.message || 'ცვლილებები ვერ შენახდა';
        this.cdr.detectChanges();
      }
    });
  }

  cancel(): void {
    if (this.isSaving) return;
    this.cancelled.emit();
  }

  /** ISO თარიღი → <input type="date"> ფორმატი */
  private toDateInput(value: string | undefined): string {
    if (!value) return '';
    const d = new Date(value);
    if (isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
}