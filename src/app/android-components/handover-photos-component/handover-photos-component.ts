import { Component, EventEmitter, Input, Output, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ParcelService, HandoverPhoto } from '../../services/Parcel.service';

type Stage = 'pickup' | 'delivery';
type Party = 'driver' | 'sender';

const MAX_FILES_PER_UPLOAD = 3;
const MAX_FILE_SIZE = 12 * 1024 * 1024; // ორიგინალის ზღვარი (კომპრესიამდე)
const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.82;

@Component({
  selector: 'app-handover-photos',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './handover-photos-component.html',
  styleUrls: ['./handover-photos-component.scss']
})
export class HandoverPhotosComponent {
  @Input() offerId = '';
  @Input() role: Party = 'sender';
  @Input() photos: HandoverPhoto[] = [];
  /** true = მხოლოდ ნახვა (ატვირთვის ღილაკი არ ჩანს), მაგ. ისტორიაში */
  @Input() readonly = false;

  @Output() changed = new EventEmitter<HandoverPhoto[]>();

  readonly stages: { key: Stage; label: string }[] = [
    { key: 'pickup', label: '📸 აღების ფოტო' },
    { key: 'delivery', label: '📸 ჩაბარების ფოტო' }
  ];

  readonly parties: Party[] = ['sender', 'driver'];

  uploading: Stage | null = null;
  error: string | null = null;

  constructor(
    private parcelService: ParcelService,
    private cdr: ChangeDetectorRef
  ) {}

  photosOf(stage: Stage, by: Party): HandoverPhoto[] {
    return (this.photos ?? []).filter(p => p.stage === stage && p.by === by);
  }

  hasPhoto(stage: Stage, by: Party): boolean {
    return this.photosOf(stage, by).length > 0;
  }

  canUpload(stage: Stage): boolean {
    return !this.readonly && (stage === 'pickup' || this.role === 'driver');
  }

  formatTime(dateString: string): string {
    if (!dateString) return '';
    const d = new Date(dateString);
    return `${d.toLocaleDateString('ka-GE', { year: 'numeric', month: 'short', day: 'numeric' })} ${d.toLocaleTimeString('ka-GE', { hour: '2-digit', minute: '2-digit' })}`;
  }

  async onSelect(event: Event, stage: Stage): Promise<void> {
    if (!this.canUpload(stage)) return;

    const input = event.target as HTMLInputElement;
    let files = Array.from(input.files ?? []);
    input.value = '';

    if (!files.length) return;

    if (files.length > MAX_FILES_PER_UPLOAD) {
      files = files.slice(0, MAX_FILES_PER_UPLOAD);
    }

    if (files.some(f => !f.type.startsWith('image/'))) {
      this.error = 'მხოლოდ სურათის ატვირთვაა შესაძლებელი';
      this.cdr.detectChanges();
      return;
    }

    if (files.some(f => f.size > MAX_FILE_SIZE)) {
      this.error = 'ფოტო ძალიან დიდია (მაქს. 12MB)';
      this.cdr.detectChanges();
      return;
    }

    this.error = null;
    this.uploading = stage;
    this.cdr.detectChanges();

    const prepared = await Promise.all(files.map(f => this.compress(f)));

    this.parcelService.uploadHandoverPhotos(this.offerId, stage, prepared).subscribe({
      next: (res) => {
        this.uploading = null;

        if (res.success && res.photos) {
          this.photos = res.photos;
          this.changed.emit(res.photos);
        } else {
          this.error = res.message || 'ატვირთვა ვერ მოხერხდა';
        }

        this.cdr.detectChanges();
      },
      error: (err) => {
        this.uploading = null;
        this.error = err.error?.message || 'ატვირთვა ვერ მოხერხდა';
        this.cdr.detectChanges();
      }
    });
  }

  /** სურათს ~1600px-მდე ამცირებს და JPEG-ად გადაჰყავს (ტრაფიკის დასაზოგად) */
  private async compress(file: File): Promise<File> {
    try {
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
      const width = Math.round(bitmap.width * scale);
      const height = Math.round(bitmap.height * scale);

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext('2d');
      if (!ctx) return file;
      ctx.drawImage(bitmap, 0, 0, width, height);
      bitmap.close?.();

      const blob = await new Promise<Blob | null>(resolve =>
        canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY)
      );

      if (!blob || blob.size >= file.size) return file;

      const name = file.name.replace(/\.[^.]+$/, '') + '.jpg';
      return new File([blob], name, { type: 'image/jpeg' });
    } catch {
      // თუ კომპრესია ვერ მოხერხდა — ორიგინალს ვტოვებთ
      return file;
    }
  }
}
