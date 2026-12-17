import { Injectable, signal } from '@angular/core';

// ⏳ ვადის გასვლის დიალოგის გლობალური გამხსნელი.
// toast-იდან, ზარის dropdown-იდან ან სხვა ნებისმიერი ადგილიდან:
//   this.expiryDialog.open(parcelId);
@Injectable({ providedIn: 'root' })
export class ParcelExpiryDialogService {
  readonly parcelId = signal<string | null>(null);

  open(parcelId: string): void {
    if (parcelId) {
      this.parcelId.set(parcelId);
    }
  }

  close(): void {
    this.parcelId.set(null);
  }
}
