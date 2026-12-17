import { Component, Input, Output, EventEmitter, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { ParcelService, DriverTrip } from '../../services/Parcel.service';

@Component({
  selector: 'app-edit-trip-form',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './edit-trip-form-component.html',
  styleUrls: ['./edit-trip-form-component.scss']
})
export class EditTripFormComponent implements OnInit, OnDestroy {
  @Input() trip!: DriverTrip;
  @Output() saved = new EventEmitter<DriverTrip>();
  @Output() cancelled = new EventEmitter<void>();

  form!: FormGroup;
  isSaving = false;
  errorMessage: string | null = null;

  /** დათანხმებული შეკვეთის შემდეგ მარშრუტი და ფასი იბლოკება */
  isLocked = false;

  readonly cities = [
    'თბილისი', 'ბათუმი', 'ქუთაისი', 'რუსთავი', 'გორი', 'ზუგდიდი', 'ფოთი',
    'ხაშური', 'სამტრედია', 'სენაკი', 'თელავი', 'ახალციხე', 'ოზურგეთი',
    'მარნეული', 'საგარეჯო', 'გურჯაანი', 'ბორჯომი', 'წყალტუბო'
  ];

  private destroy$ = new Subject<void>();

  constructor(
    private fb: FormBuilder,
    private parcelService: ParcelService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.isLocked = !!(this.trip.acceptedShippings && this.trip.acceptedShippings.length > 0);

    this.form = this.fb.group({
      from: [{ value: this.trip.from ?? '', disabled: this.isLocked }, [Validators.required, Validators.minLength(2)]],
      to: [{ value: this.trip.to ?? '', disabled: this.isLocked }, [Validators.required, Validators.minLength(2)]],
      departureDate: [this.toDateTimeInput(this.trip.departureDate), [Validators.required]],
      availableSpace: [this.trip.availableSpace ?? null, [Validators.required, Validators.min(1)]],
      pricePerKg: [{ value: this.trip.pricePerKg ?? null, disabled: this.isLocked }, [Validators.required, Validators.min(0)]],
      comments: [this.trip.comments ?? '', [Validators.maxLength(500)]]
    });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  isInvalid(name: string): boolean {
    const c = this.form.get(name);
    return !!(c && c.invalid && (c.dirty || c.touched));
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (!this.trip._id) return;

    // getRawValue — რომ დაბლოკილი ველებიც წაიკითხოს
    const v = this.form.getRawValue();
    const payload: any = {
      departureDate: new Date(v.departureDate).toISOString(),
      departureTime: String(v.departureDate).slice(11, 16),
      availableSpace: Number(v.availableSpace),
      comments: (v.comments || '').trim()
    };

    // მარშრუტსა და ფასს ვაგზავნით მხოლოდ თუ არ არის დაბლოკილი
    if (!this.isLocked) {
      payload.from = String(v.from).trim();
      payload.to = String(v.to).trim();
      payload.pricePerKg = Number(v.pricePerKg);
    }

    this.isSaving = true;
    this.errorMessage = null;
    this.cdr.detectChanges();

    this.parcelService.updateTrip(this.trip._id, payload)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res: any) => {
          this.isSaving = false;
          if (res.success) {
            const updated = res.trip ?? res.data ?? { ...this.trip, ...payload };
            this.saved.emit({ ...this.trip, ...updated });
          } else {
            this.errorMessage = res.message ?? 'შენახვა ვერ მოხერხდა';
          }
          this.cdr.detectChanges();
        },
        error: (err) => {
          this.isSaving = false;
          this.errorMessage = err.error?.message || 'შენახვა ვერ მოხერხდა';
          this.cdr.detectChanges();
        }
      });
  }

  cancel(): void {
    this.cancelled.emit();
  }

  /** ISO → yyyy-MM-ddTHH:mm (datetime-local, ლოკალური დრო) */
  private toDateTimeInput(iso: string | undefined): string {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  }
}
