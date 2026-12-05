import {
  Component, EventEmitter, HostListener, Inject, Input,
  OnDestroy, OnInit, Output, PLATFORM_ID
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { BodyPortalDirective } from '../directives/body-portal.directive';
import { LogoutIconComponent } from '../directives/logout-icon.component';

@Component({
  selector: 'app-confirm-modal',
  standalone: true,
  imports: [CommonModule, LogoutIconComponent],
  // host ელემენტი თვითონ გადადის <body>-ში (Angular 15+)
  hostDirectives: [BodyPortalDirective],
  templateUrl: './confirm-modal-component.html',
  styleUrls: ['./confirm-modal-component.scss']
})
export class ConfirmModalComponent implements OnInit, OnDestroy {
  @Input() title = 'დადასტურება';
  @Input() message = '';
  @Input() icon = '❓';
  /** 'logout' → ჭიშკარი + მანქანის ანიმირებული იკონი */
  @Input() iconType: 'emoji' | 'logout' = 'emoji';
  @Input() okLabel = 'დადასტურება';
  @Input() cancelLabel = 'გაუქმება';
  @Input() danger = false;
  @Input() loading = false;
  @Input() errorMessage: string | null = null;

  @Output() confirmed = new EventEmitter<void>();
  @Output() cancelled = new EventEmitter<void>();

  constructor(@Inject(PLATFORM_ID) private platformId: Object) {}

  ngOnInit(): void {
    if (isPlatformBrowser(this.platformId)) {
      document.body.style.overflow = 'hidden';
    }
  }

  ngOnDestroy(): void {
    if (isPlatformBrowser(this.platformId)) {
      document.body.style.overflow = '';
    }
  }

  @HostListener('document:keydown.escape')
  onEsc(): void {
    if (!this.loading) this.cancelled.emit();
  }

  onBackdrop(): void {
    if (!this.loading) this.cancelled.emit();
  }
}