import { Component, effect, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';

// ⚠️ დაარეგულირეთ იმპორტის გზები
import { ParcelService, ParcelRequest } from '../../services/Parcel.service';
import { ParcelExpiryDialogService } from '../../services/ParcelExpiryDialog.service';

// ხვალინდელი დღე თბილისის დროით (UTC+4) YYYY-MM-DD ფორმატში
function tbilisiTomorrowStr(): string {
  return new Date(Date.now() + 28 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

@Component({
  selector: 'app-parcel-expiry-dialog',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './parcel-expiry-dialog.html',
  styleUrl: './parcel-expiry-dialog.scss'
})
export class ParcelExpiryDialog {

  readonly parcel = signal<ParcelRequest | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly success = signal(false);
  readonly errorMessage = signal<string | null>(null);

  // true → განცხადება აღარ არსებობს (წაიშალა) ან უკვე დაკავებულია
  readonly unavailable = signal(false);

  readonly newDate = signal('');
  readonly minDate = tbilisiTomorrowStr();

  private closeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    readonly dialog: ParcelExpiryDialogService,
    private parcelService: ParcelService
  ) {
    effect(() => {
      const id = this.dialog.parcelId();
      untracked(() => this.onOpen(id));
    });
  }

  private onOpen(id: string | null): void {
    if (this.closeTimer) {
      clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }

    this.parcel.set(null);
    this.loading.set(false);
    this.saving.set(false);
    this.success.set(false);
    this.errorMessage.set(null);
    this.unavailable.set(false);
    this.newDate.set('');

    if (!id) {
      return;
    }

    this.loading.set(true);

    this.parcelService.getParcelRequest(id).subscribe({
      next: res => {
        this.loading.set(false);

        const p = res?.data ?? null;

        if (!p) {
          this.markDeleted();
          return;
        }

        if (p.status && p.status !== 'pending') {
          this.unavailable.set(true);
          this.errorMessage.set('ამ განცხადების თარიღის შეცვლა აღარ შეიძლება — ის უკვე დაკავებულია.');
          return;
        }

        this.parcel.set(p);
      },
      error: err => {
        this.loading.set(false);

        if (err?.status === 404) {
          this.markDeleted();
        } else {
          this.errorMessage.set('განცხადების ჩატვირთვა ვერ მოხერხდა');
        }
      }
    });
  }

  private markDeleted(): void {
    this.unavailable.set(true);
    this.errorMessage.set('განცხადებას ვადა გაუვიდა და წაიშალა');
  }

  onDateInput(event: Event): void {
    this.newDate.set((event.target as HTMLInputElement).value);
    this.errorMessage.set(null);
  }

  get canSave(): boolean {
    const d = this.newDate();
    return !!d && d >= this.minDate && !this.saving() && !this.success();
  }

  save(): void {
    const id = this.dialog.parcelId();
    const date = this.newDate();

    if (!id || !date) {
      return;
    }

    if (date < this.minDate) {
      this.errorMessage.set('აირჩიეთ ხვალინდელი ან უფრო გვიანდელი თარიღი');
      return;
    }

    this.saving.set(true);
    this.errorMessage.set(null);

    this.parcelService.updateParcelRequest(id, { shipDate: date }).subscribe({
      next: () => {
        this.saving.set(false);
        this.success.set(true);

        this.closeTimer = setTimeout(() => this.close(), 1600);
      },
      error: err => {
        this.saving.set(false);

        if (err?.status === 404) {
          this.markDeleted();
          return;
        }

        if (err?.error?.code === 'SHIP_DATE_EXPIRED') {
          this.errorMessage.set('აირჩიეთ ხვალინდელი ან უფრო გვიანდელი თარიღი');
          return;
        }

        this.errorMessage.set(
          err?.error?.message || err?.message || 'თარიღის შეცვლა ვერ მოხერხდა'
        );
      }
    });
  }

  formatDate(value?: string): string {
    return this.parcelService.formatDate(value || '');
  }

  close(): void {
    this.dialog.close();
  }

  onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.close();
    }
  }
}
