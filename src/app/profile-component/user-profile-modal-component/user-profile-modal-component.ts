import { Component, EventEmitter, Input, OnInit, Output, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ParcelService, PublicProfile, PublicRoleStats } from '../../services/Parcel.service';

@Component({
  selector: 'app-user-profile-modal',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './user-profile-modal-component.html',
  styleUrls: ['./user-profile-modal-component.scss']
})
export class UserProfileModalComponent implements OnInit {
  @Input() userId = '';
  @Input() role: 'driver' | 'sender' = 'sender';
  @Output() close = new EventEmitter<void>();

  profile: PublicProfile | null = null;
  isLoading = true;
  errorMessage = '';
  stars = [1, 2, 3, 4, 5];

  constructor(private parcelService: ParcelService, private cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    if (!this.userId) {
      this.isLoading = false;
      this.errorMessage = 'პროფილი ვერ მოიძებნა';
      return;
    }

    this.parcelService.getPublicProfile(this.userId).subscribe({
      next: (res) => {
        if (res.success && res.data) this.profile = res.data;
        else this.errorMessage = res.message || 'პროფილი ვერ მოიძებნა';
        this.isLoading = false;
        this.cdr.detectChanges();
      },
      error: () => {
        this.errorMessage = 'პროფილის ჩატვირთვა ვერ მოხერხდა';
        this.isLoading = false;
        this.cdr.detectChanges();
      }
    });
  }

  // თუ backend-მა ამ როლის მონაცემი არ დააბრუნა, ნულოვანი სტატისტიკით ვაჩვენებთ
  get stats(): PublicRoleStats | null {
    if (!this.profile) return null;

    const s = this.profile[this.role];
    return {
      ratingAvg: s?.ratingAvg ?? 0,
      ratingCount: s?.ratingCount ?? 0,
      completed: s?.completed ?? 0,
      reviews: s?.reviews ?? []
    };
  }

  get roleLabel(): string {
    return this.role === 'driver' ? '🚗 მძღოლი' : '📦 გამგზავნი';
  }

  get completedLabel(): string {
    return this.role === 'driver' ? 'წაღებული ნივთი' : 'გაგზავნილი ნივთი';
  }

  isStarFilled(star: number, value: number): boolean {
    return star <= Math.round(value);
  }

  formatDate(d?: string): string {
    if (!d) return '—';
    return new Date(d).toLocaleDateString('ka-GE', { year: 'numeric', month: 'long' });
  }
}