import {
  Component, OnInit, OnDestroy, ChangeDetectorRef,
  ViewChild, TemplateRef, ViewContainerRef, EmbeddedViewRef,
  ElementRef, Renderer2, PLATFORM_ID, Inject
} from '@angular/core';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { SmsVerificationService, UserProfile } from '../../services/smsverifikation.service';
import { ParcelService, PickupOffer, TripPickupRequest, HandoverPhoto } from '../../services/Parcel.service';
import { ConversationsListComponent, Conversation } from '../../chat/conversations-list-component/conversations-list-component';
import { ChatModalImprovedComponent } from '../../chat/chat-modal-component/chat-modal-component';
import { SocketNotificationService } from '../../services/Socketnotification.service';
import { ReviewModalComponent } from '../../Product-Colection/review-modal-component/review-modal-component';
import { StarRatingComponent } from '../../Product-Colection/star-rating-component/star-rating-component';
// 📸 აღების / ჩაბარების ფოტოების კომპონენტი
import { HandoverPhotosComponent } from '../handover-photos-component/handover-photos-component';
// 🪟 body-ში გადატანა + საერთო დიალოგი + გამოსვლის იკონი
import { BodyPortalDirective } from '../directives/body-portal.directive';
import { ConfirmModalComponent } from '../confirm-modal-component/confirm-modal-component';
import { LogoutIconComponent } from '../directives/logout-icon.component';
// ✏️ განცხადების რედაქტირების ფორმა (პირდაპირ ბარათში)
import { EditParcelFormComponent } from '../edit-parcel-form-component/edit-parcel-form-component';


interface ParcelRequest {
  _id: string;
  from: string;
  to: string;
  weight: number;
  value: number;
  status: 'pending' | 'accepted' | 'in-transit' | 'delivered';
  createdAt: string;
  images?: string[];
  // ✏️ რედაქტირებისთვის საჭირო ველები
  shipDate?: string;
  description?: string;
  senderPhone?: string;
  recipientPhone?: string;
  notes?: string;
}

type ProfileTab = 'new' | 'active' | 'requests' | 'history';

interface ConfirmDialog {
  title: string;
  message: string;
  okLabel: string;
  danger: boolean;
  onOk: () => void;
}

const PICKUP_NOTIFICATION_TYPES = [
  'pickup_offer',
  'pickup_offer_accepted',
  'pickup_offer_rejected',
  'pickup_offer_driver_completed',
  'pickup_offer_sender_confirmed',
  'trip_pickup_request_accepted',
  'trip_pickup_request_rejected'
];

@Component({
  selector: 'app-sender-profile',
  templateUrl: './sender-profile-component.html',
  styleUrls: ['./sender-profile-component.scss'],
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    ConversationsListComponent,
    ChatModalImprovedComponent,
    ReviewModalComponent,
    StarRatingComponent,
    HandoverPhotosComponent,
    BodyPortalDirective,
    ConfirmModalComponent,
    LogoutIconComponent,
    EditParcelFormComponent,
  ]
})
export class SenderProfileComponent implements OnInit, OnDestroy {
  userId = '';
  firstName = '';
  lastName = '';
  email = '';
  phone = '';
  personalNumber = '';
  phoneVerified = false;

  profileForm!: FormGroup;
  isEditing = false;
  isSaving = false;
  isLoading = false;
  errorMessage: string | null = null;

  // ✅ აქტიური ტაბი (ავტომატურად ირჩევა პირველი ჩატვირთვისას)
  tab: ProfileTab = 'new';
  private tabChosen = false;
  private initialLoads = 0;

  userRequests: ParcelRequest[] = [];
  isLoadingRequests = false;
  deletingRequestId: string | null = null;

  // ✏️ რომელი განცხადება რედაქტირდება ამჟამად (ბარათი ფორმად გადაიქცევა)
  editingRequestId: string | null = null;
  private requestedRequestEditId: string | null = null;
  private requestsLoaded = false;

  showConversations = false;
  showChatModal = false;
  selectedConversation: Conversation | null = null;
  dismissingRequestId: string | null = null;
  unreadCount = 0;

  incomingOffers: PickupOffer[] = [];
  inProgressOffers: PickupOffer[] = [];
  sentCompleted: PickupOffer[] = [];

  // ჩემი გაგზავნილი trip-მოთხოვნები
  outgoingTripRequests: TripPickupRequest[] = [];

  respondingOfferId: string | null = null;
  completingOfferId: string | null = null;

  // 🚪 გამოსვლა + 🗑️ ანგარიშის წაშლა
  showLogoutConfirm = false;
  showDeleteAccountModal = false;
  isDeletingAccount = false;
  deleteAccountError: string | null = null;

  // ⭐ რეიტინგი
  ratingAvg = 0;
  ratingCount = 0;

  // ⭐ შეფასების მოდალი
  showReviewModal = false;
  reviewOfferId = '';
  reviewTargetName = '';
  reviewTargetRole: 'driver' | 'sender' = 'driver';

  // 🔔 Toast + დადასტურების დიალოგი
  toast: { text: string; type: 'ok' | 'err' } | null = null;
  private toastTimer: any = null;
  confirmDialog: ConfirmDialog | null = null;

  // 💬 Portal
  @ViewChild('chatPortal') chatPortalTemplate!: TemplateRef<any>;
  private chatPortalView: EmbeddedViewRef<any> | null = null;
  private viewportResizeHandler = () => this.updateChatViewportHeight();

  // 💬 შეტყობინებების მოდალი — გადააქვს <body>-ში
  private conversationsModalEl?: HTMLElement;

  @ViewChild('conversationsModal')
  set conversationsModalRef(ref: ElementRef<HTMLElement> | undefined) {
    if (ref) {
      if (this.isBrowser) {
        this.conversationsModalEl = ref.nativeElement;
        document.body.appendChild(ref.nativeElement);
      }
    } else if (this.conversationsModalEl) {
      this.conversationsModalEl.remove();
      this.conversationsModalEl = undefined;
    }
  }

  private lastHandledNotification: any = null;
  private destroy$ = new Subject<void>();

  constructor(
    private fb: FormBuilder,
    private router: Router,
    private route: ActivatedRoute,
    private smsService: SmsVerificationService,
    private parcelService: ParcelService,
    private socketService: SocketNotificationService,
    private cdr: ChangeDetectorRef,
    private vcRef: ViewContainerRef,
    private renderer: Renderer2,
    @Inject(PLATFORM_ID) private platformId: Object
  ) {}

  // ✅ SSR-დაცვა: true მხოლოდ ბრაუზერში
  private get isBrowser(): boolean {
    return isPlatformBrowser(this.platformId);
  }

  // ============================================================
  // 📊 მთვლელები (ტაბების ბეჯებისთვის)
  // ============================================================
  get activeOutgoingRequests(): TripPickupRequest[] {
    return this.outgoingTripRequests.filter(r => r.status !== 'rejected');
  }

  get rejectedOutgoingRequests(): TripPickupRequest[] {
    return this.outgoingTripRequests.filter(r => r.status === 'rejected');
  }

  get newCount(): number {
    return this.incomingOffers.length;
  }

  get activeCount(): number {
    return this.inProgressOffers.length + this.activeOutgoingRequests.length;
  }

  /** რამდენ მიწოდებას ელოდება ჩემი დადასტურება (მძღოლმა უკვე დაასრულა) */
  get needsMyAction(): number {
    return this.inProgressOffers.filter(o => o.driverConfirmedComplete).length;
  }

  get historyCount(): number {
    return this.sentCompleted.length + this.rejectedOutgoingRequests.length;
  }

  // ============================================================
  // LIFECYCLE
  // ============================================================
  ngOnInit(): void {
    this.initProfileForm();

    if (!this.smsService.isAuthenticated()) {
      this.router.navigate(['/login']);
      return;
    }

    this.route.queryParamMap
      .pipe(takeUntil(this.destroy$))
      .subscribe(params => {
        const requestId = params.get('editParcel');
        if (!requestId) return;

        this.requestedRequestEditId = requestId;
        this.tab = 'requests';
        this.tabChosen = true;
        if (this.requestsLoaded) this.openRequestedRequestEdit();
      });

    this.loadUserData();

    this.socketService.getUnreadCount()
      .pipe(takeUntil(this.destroy$))
      .subscribe(count => {
        this.unreadCount = count;
        this.cdr.detectChanges();
      });

    this.socketService.getNotifications()
      .pipe(takeUntil(this.destroy$))
      .subscribe(notifications => {
        const latest = notifications[0];
        if (!latest || latest === this.lastHandledNotification) return;

        this.lastHandledNotification = latest;

        if (PICKUP_NOTIFICATION_TYPES.includes(latest.type)) {
          this.loadPickupOffers();
          this.loadOutgoingTripRequests();
          this.loadRatingStats();
          // 📦 განცხადების სტატუსი შეიძლება შეცვლილიყო (მაგ. მძღოლი დათანხმდა)
          this.loadUserRequests();
        }
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    this.unmountChatFromBody();
    clearTimeout(this.toastTimer);

    this.conversationsModalEl?.remove();
    this.conversationsModalEl = undefined;

    if (this.isBrowser) {
      if (window.visualViewport) {
        window.visualViewport.removeEventListener('resize', this.viewportResizeHandler);
        window.visualViewport.removeEventListener('scroll', this.viewportResizeHandler);
      }
      document.body.style.overflow = '';
      document.body.style.position = '';
      document.body.style.width = '';
      document.body.style.top = '';
    }
  }

  // ============================================================
  // ტაბები
  // ============================================================
  selectTab(tab: ProfileTab): void {
    this.tab = tab;
    this.tabChosen = true;

    // ✏️ ტაბის შეცვლისას ღია რედაქტირების ფორმა იხურება
    // (ფორმა მაინც ნადგურდება, ამიტომ დაბრუნებისას ძველი "ღია" მდგომარეობა არ დარჩეს)
    this.editingRequestId = null;
  }

  /** პირველი ჩატვირთვის შემდეგ ავტომატურად ვირჩევთ ყველაზე საჭირო ტაბს */
  private markLoaded(): void {
    if (this.tabChosen) return;
    this.initialLoads++;
    if (this.initialLoads < 3) return;

    this.tabChosen = true;
    if (this.newCount > 0) this.tab = 'new';
    else if (this.activeCount > 0) this.tab = 'active';
    else this.tab = 'requests';
  }

  // ============================================================
  // 🔔 Toast + Confirm
  // ============================================================
  private showToast(text: string, type: 'ok' | 'err' = 'ok'): void {
    this.toast = { text, type };
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toast = null;
      this.cdr.detectChanges();
    }, 3200);
    this.cdr.detectChanges();
  }

  private askConfirm(opts: Omit<ConfirmDialog, 'danger'> & { danger?: boolean }): void {
    this.confirmDialog = { danger: false, ...opts };
    this.cdr.detectChanges();
  }

  confirmOk(): void {
    const action = this.confirmDialog?.onOk;
    this.confirmDialog = null;
    action?.();
    this.cdr.detectChanges();
  }

  confirmCancel(): void {
    this.confirmDialog = null;
    this.cdr.detectChanges();
  }

  // ============================================================
  // მონაცემების ჩატვირთვა
  // ============================================================
  private loadUserData(): void {
    this.isLoading = true;
    this.errorMessage = null;
    this.cdr.detectChanges();

    this.smsService.getProfile()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
      next: (res) => {
        this.isLoading = false;

        if (res.success && res.user) {
          this.applyUserData(res.user);
          this.loadUserRequests();
          this.loadPickupOffers();
          this.loadOutgoingTripRequests();
          this.loadRatingStats();
        } else {
          this.errorMessage = res.message ?? 'მომხმარებლის ინფორმაცია ვერ ჩაიკითხა';
        }

        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isLoading = false;

        if (err.status === 401) {
          this.smsService.clearAuthToken();
          this.router.navigate(['/login']);
          return;
        }

        this.errorMessage = 'მომხმარებლის ინფორმაცია ვერ ჩაიკითხა';
        this.cdr.detectChanges();
      }
    });
  }

  private loadRatingStats(): void {
    if (!this.userId) return;

    this.parcelService.getUserRatingStats(this.userId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
      next: (res) => {
        const stats = res.stats ?? res.data;
        this.ratingAvg = stats?.ratingAvg ?? 0;
        this.ratingCount = stats?.ratingCount ?? 0;
        this.cdr.detectChanges();
      },
      error: (err) => console.error('Error loading rating stats:', err)
    });
  }

  private loadUserRequests(): void {
    this.isLoadingRequests = true;
    this.cdr.detectChanges();

    this.parcelService.getUserRequests()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
      next: (res: any) => {
        this.isLoadingRequests = false;
        this.userRequests = res.success && res.requests ? res.requests : [];
        this.requestsLoaded = true;
        this.openRequestedRequestEdit();

        // თუ რედაქტირებადი განცხადება აღარ არის pending ან აღარ არსებობს — ფორმას ვხურავთ
        if (this.editingRequestId) {
          const editing = this.userRequests.find(r => r._id === this.editingRequestId);
          if (!editing || !this.canEditRequest(editing)) {
            this.editingRequestId = null;
          }
        }

        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isLoadingRequests = false;
        this.userRequests = [];
        this.requestsLoaded = true;
        console.error('Error loading requests:', err);
        this.cdr.detectChanges();
      }
    });
  }

  private loadPickupOffers(): void {
    this.parcelService.getIncomingOffers()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
      next: (res) => {
        this.incomingOffers = res.success && res.offers ? res.offers : [];
        this.markLoaded();
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.incomingOffers = [];
        console.error('Error loading incoming offers:', err);
        this.markLoaded();
        this.cdr.detectChanges();
      }
    });

    this.parcelService.getMyInProgressOffers()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
      next: (res) => {
        this.inProgressOffers = res.success && res.offers ? res.offers : [];
        this.markLoaded();
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.inProgressOffers = [];
        console.error('Error loading in-progress offers:', err);
        this.markLoaded();
        this.cdr.detectChanges();
      }
    });

    this.parcelService.getMySentCompleted()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
      next: (res) => {
        this.sentCompleted = res.success && res.offers ? res.offers : [];
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.sentCompleted = [];
        console.error('Error loading sent-completed offers:', err);
        this.cdr.detectChanges();
      }
    });
  }

  private loadOutgoingTripRequests(): void {
    this.parcelService.getMyTripPickupRequests()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
      next: (res) => {
        this.outgoingTripRequests = res.success && res.requests ? res.requests : [];
        this.markLoaded();
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.outgoingTripRequests = [];
        console.error('Error loading outgoing trip requests:', err);
        this.markLoaded();
        this.cdr.detectChanges();
      }
    });
  }

  // ============================================================
  // შეთავაზებებზე პასუხი / დადასტურება
  // ============================================================
  confirmRejectOffer(offer: PickupOffer): void {
    this.askConfirm({
      title: 'უარყოფა?',
      message: 'ნამდვილად გსურთ ამ მძღოლის შეთავაზების უარყოფა?',
      okLabel: '❌ უარყოფა',
      danger: true,
      onOk: () => this.respondToOffer(offer, false)
    });
  }

  respondToOffer(offer: PickupOffer, accept: boolean): void {
    this.respondingOfferId = offer._id;
    this.cdr.detectChanges();

    this.parcelService.respondToOffer(offer._id, accept)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
      next: (res) => {
        this.respondingOfferId = null;
        if (res.success) {
          this.loadPickupOffers();
          // განცხადების სტატუსი შეიცვალა — სიას ვანახლებთ, რომ რედაქტირების ღილაკი გაქრეს
          this.loadUserRequests();
          this.showToast(accept ? '✅ დათანხმდით — ნივთი მიწოდების პროცესშია' : 'მოთხოვნა უარყოფილია');
          if (accept) this.tab = 'active';
        } else {
          this.showToast('❌ ' + (res.message || 'ოპერაცია ვერ შესრულდა'), 'err');
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.respondingOfferId = null;
        this.showToast('❌ ' + (err.error?.message || 'ოპერაცია ვერ შესრულდა'), 'err');
      }
    });
  }

  confirmSenderComplete(offer: PickupOffer): void {
    if (!this.hasDriverPhoto(offer, 'delivery')) {
      this.showToast('📷 მძღოლის ჩაბარების ფოტოს მოლოდინშია', 'err');
      return;
    }

    this.completingOfferId = offer._id;
    this.cdr.detectChanges();

    this.parcelService.confirmPickupCompleteBySender(offer._id)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
      next: (res) => {
        this.completingOfferId = null;
        if (res.success) {
          this.loadPickupOffers();
          this.loadUserRequests();
          // ⭐ დადასტურების შემდეგ მაშინვე გამოდის მძღოლის შეფასების ფანჯარა
          this.openReview(offer);
        } else {
          this.showToast('❌ ' + (res.message || 'ოპერაცია ვერ შესრულდა'), 'err');
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.completingOfferId = null;
        this.showToast('❌ ' + (err.error?.message || 'ოპერაცია ვერ შესრულდა'), 'err');
      }
    });
  }

  // ============================================================
  // 📸 აღების / ჩაბარების ფოტოები
  // ============================================================
  hasMyPhoto(offer: PickupOffer, stage: 'pickup' | 'delivery'): boolean {
    return !!offer.handoverPhotos?.some(p => p.stage === stage && p.by === 'sender');
  }

  hasDriverPhoto(offer: PickupOffer, stage: 'pickup' | 'delivery'): boolean {
    return !!offer.handoverPhotos?.some(p => p.stage === stage && p.by === 'driver');
  }

  onPhotosChanged(offer: PickupOffer, photos: HandoverPhoto[]): void {
    offer.handoverPhotos = photos;
    this.cdr.detectChanges();
  }

  // ============================================================
  // ⭐ შეფასების სისტემა
  // ============================================================
  openReview(offer: PickupOffer): void {
    const driver = this.driverOf(offer);
    this.reviewOfferId = offer._id;
    this.reviewTargetName = driver ? `${driver.firstName} ${driver.lastName}` : 'მძღოლი';
    this.reviewTargetRole = 'driver';
    this.showReviewModal = true;
    this.cdr.detectChanges();
  }

  closeReview(): void {
    this.showReviewModal = false;
    this.reviewOfferId = '';
    this.cdr.detectChanges();
  }

  onReviewSubmitted(): void {
    this.showReviewModal = false;
    this.reviewOfferId = '';
    this.loadPickupOffers();
    this.loadRatingStats();
    this.showToast('✅ მადლობა შეფასებისთვის!');
  }

  hasReviewed(offer: PickupOffer): boolean {
    return !!offer.reviewedBySender;
  }

  // ============================================================
  // populate helper-ები
  // ============================================================
  driverOf(offer: PickupOffer): any {
    return typeof offer.driverId === 'object' ? offer.driverId : null;
  }

  senderOf(offer: PickupOffer): any {
    return typeof offer.senderId === 'object' ? offer.senderId : null;
  }

  parcelOf(offer: PickupOffer): any {
    return typeof offer.parcelId === 'object' ? offer.parcelId : null;
  }

  driverOfTripRequest(request: TripPickupRequest): any {
    return typeof request.driverId === 'object' ? request.driverId : null;
  }

  tripOfRequest(request: TripPickupRequest): any {
    return typeof request.tripId === 'object' ? request.tripId : null;
  }

  getTripRequestStatusLabel(status: string): string {
    const labels: { [key: string]: string } = {
      'pending': '⏳ პასუხის მოლოდინში',
      'accepted': '✅ დათანხმებულია',
      'rejected': '❌ უარყოფილია'
    };
    return labels[status] || status;
  }

  getTripRequestStatusColor(status: string): string {
    const colors: { [key: string]: string } = {
      'pending': '#f59e0b',
      'accepted': '#10b981',
      'rejected': '#ef4444'
    };
    return colors[status] || '#6b7280';
  }

  dismissTripRequest(request: TripPickupRequest): void {
    this.dismissingRequestId = request._id;
    this.cdr.detectChanges();

    this.parcelService.deleteMyTripPickupRequest(request._id)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
      next: (res) => {
        this.dismissingRequestId = null;
        if (res.success) {
          this.outgoingTripRequests = this.outgoingTripRequests.filter(r => r._id !== request._id);
        } else {
          this.showToast('❌ ' + (res.message || 'წაშლა ვერ მოხერხდა'), 'err');
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.dismissingRequestId = null;
        this.showToast('❌ ' + (err.error?.message || 'წაშლა ვერ მოხერხდა'), 'err');
      }
    });
  }

  // ============================================================
  // პროფილის მონაცემები / ფორმა
  // ============================================================
  private applyUserData(user: UserProfile): void {
    this.userId = (user as any)._id ?? '';
    this.firstName = user.firstName;
    this.lastName = user.lastName;
    this.email = user.email;
    this.phone = user.phone;
    this.personalNumber = user.personalNumber;
    this.phoneVerified = user.phoneVerified;

    if (this.profileForm) {
      this.patchFormFromState();
    } else {
      this.initProfileForm();
    }
  }

  private patchFormFromState(): void {
    this.profileForm?.patchValue({
      firstName: this.firstName,
      lastName: this.lastName,
      email: this.email,
      personalNumber: this.personalNumber
    });
  }

  private initProfileForm(): void {
    this.profileForm = this.fb.group({
      firstName: [this.firstName, [Validators.required, Validators.minLength(2)]],
      lastName: [this.lastName, [Validators.required, Validators.minLength(2)]],
      email: [this.email, [Validators.required, Validators.email]],
      personalNumber: [{ value: this.personalNumber, disabled: true }]
    });
  }

  getUserInitials(): string {
    return `${this.firstName.charAt(0)}${this.lastName.charAt(0)}`.toUpperCase() || '?';
  }

  getRoleLabel(): string {
    return 'გამგზავნი';
  }

  formatPhone(phone: string | undefined): string {
    if (!phone) return '—';
    if (phone.startsWith('995')) {
      return `+995 ${phone.slice(3, 6)} ${phone.slice(6, 8)} ${phone.slice(8)}`;
    }
    return `+995 ${phone.slice(0, 3)} ${phone.slice(3, 5)} ${phone.slice(5)}`;
  }

  /** tel: ბმული — ერთი დაკლიკებით დარეკვა */
  telHref(phone: string | undefined): string {
    const digits = (phone || '').replace(/\D/g, '');
    if (!digits) return '';
    return 'tel:+' + (digits.startsWith('995') ? digits : '995' + digits);
  }

  formatDate(dateString: string | undefined): string {
    if (!dateString) return '—';
    return new Date(dateString).toLocaleDateString('ka-GE', {
      year: 'numeric', month: 'short', day: 'numeric'
    });
  }

  formatDateTime(dateString: string | undefined): string {
    if (!dateString) return '—';
    const date = new Date(dateString);
    return `${date.toLocaleDateString('ka-GE', {
      year: 'numeric', month: 'short', day: 'numeric'
    })} ${date.toLocaleTimeString('ka-GE', { hour: '2-digit', minute: '2-digit' })}`;
  }

  isFieldInvalid(fieldName: string): boolean {
    const field = this.profileForm?.get(fieldName);
    return !!(field && field.invalid && (field.dirty || field.touched));
  }

  toggleEditMode(): void {
    this.isEditing = !this.isEditing;
    this.errorMessage = null;
    if (this.isEditing) this.scrollToTop();
  }

  cancelEdit(): void {
    this.isEditing = false;
    this.errorMessage = null;
    this.patchFormFromState();
  }

  saveProfile(): void {
    if (this.profileForm.invalid) {
      this.markFormAsTouched();
      return;
    }

    this.errorMessage = null;
    this.isSaving = true;
    this.cdr.detectChanges();

    const updateData = this.profileForm.getRawValue();

    this.smsService.updateProfile(updateData)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
      next: (res) => {
        this.isSaving = false;

        if (res.success && res.user) {
          this.applyUserData(res.user);
          this.isEditing = false;
          this.showToast('✅ პროფილი განახლდა');
        } else {
          this.errorMessage = res.message ?? 'ცვლილებები ვერ შენახდა';
        }

        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isSaving = false;
        this.errorMessage = err.error?.message || 'ცვლილებები ვერ შენახდა';
        this.cdr.detectChanges();
      }
    });
  }

  private scrollToTop(): void {
    if (this.isBrowser) window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ============================================================
  // 💬 ჩატი — portal + body lock
  // ============================================================
  toggleConversations(): void {
    this.showConversations = !this.showConversations;
  }

  onConversationSelected(conversation: Conversation): void {
    const conversationId = String(
      (conversation as any).conversationId ||
      (conversation as any).requestId ||
      ''
    ).trim();

    const recipientId = String(
      (conversation as any).userId ||
      (conversation as any).recipientId ||
      (conversation as any).otherUserId ||
      ''
    ).trim();

    const recipientName = String(
      (conversation as any).userName ||
      (conversation as any).recipientName ||
      'მომხმარებელი'
    ).trim();

    if (!conversationId) {
      console.error('❌ conversationId/requestId არ არსებობს:', conversation);
      return;
    }

    if (!recipientId || recipientId.startsWith('unknown_')) {
      console.error('❌ recipientId არ არსებობს:', conversation);
      return;
    }

    this.selectedConversation = {
      ...conversation,
      conversationId,
      userId: recipientId,
      userName: recipientName
    };

    this.socketService.registerConversationMeta(conversationId, recipientId, recipientName);

    this.showConversations = false;
    this.showChatModal = true;

    if (this.isBrowser) {
      document.body.style.overflow = 'hidden';
      document.body.style.position = 'fixed';
      document.body.style.width = '100%';
      document.body.style.top = `-${window.scrollY}px`;

      this.updateChatViewportHeight();
      if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', this.viewportResizeHandler);
        window.visualViewport.addEventListener('scroll', this.viewportResizeHandler);
      }
    }

    this.cdr.detectChanges();

    setTimeout(() => {
      this.mountChatToBody();
    });
  }

  closeChatModal(): void {
    this.showChatModal = false;
    this.selectedConversation = null;
    this.unmountChatFromBody();

    if (this.isBrowser) {
      if (window.visualViewport) {
        window.visualViewport.removeEventListener('resize', this.viewportResizeHandler);
        window.visualViewport.removeEventListener('scroll', this.viewportResizeHandler);
      }

      const scrollY = document.body.style.top;
      document.body.style.overflow = '';
      document.body.style.position = '';
      document.body.style.width = '';
      document.body.style.top = '';
      window.scrollTo(0, parseInt(scrollY || '0') * -1);
    }

    this.cdr.detectChanges();
  }

  private mountChatToBody(): void {
    if (!this.isBrowser) return;
    if (this.chatPortalView || !this.chatPortalTemplate) return;
    this.chatPortalView = this.vcRef.createEmbeddedView(this.chatPortalTemplate);
    this.chatPortalView.detectChanges();
    this.chatPortalView.rootNodes.forEach((node: Node) => {
      this.renderer.appendChild(document.body, node);
    });
  }

  private unmountChatFromBody(): void {
    if (!this.chatPortalView) return;
    this.chatPortalView.destroy();
    this.chatPortalView = null;
  }

  private updateChatViewportHeight(): void {
    if (!this.isBrowser) return;
    const vv = window.visualViewport;
    if (!vv) return;
    document.documentElement.style.setProperty('--chat-vh', `${vv.height}px`);
    document.documentElement.style.setProperty('--chat-offset-top', `${vv.offsetTop}px`);
  }

  // ============================================================
  // ნავიგაცია
  // ============================================================
  goToDashboard(): void {
    this.router.navigate(['/dashboard']);
  }

  openSendItemFlow(): void {
    this.router.navigate(['/send']);
  }

  viewRequestDetails(requestId: string): void {
    this.router.navigate(['/request', requestId]);
  }

  // ============================================================
  // ✏️ განცხადების რედაქტირება (ბარათი ფორმად გადაიქცევა)
  // ============================================================
  /** რედაქტირება შეიძლება მხოლოდ სანამ მძღოლი არ დათანხმებულა */
  canEditRequest(request: ParcelRequest): boolean {
    return !request.status || request.status === 'pending';
  }

  openEditRequest(request: ParcelRequest): void {
    if (!request._id) return;
    this.editingRequestId = request._id;
    this.cdr.detectChanges();
  }

  private openRequestedRequestEdit(): void {
    const requestId = this.requestedRequestEditId;
    if (!requestId) return;

    const request = this.userRequests.find(item => item._id === requestId);
    this.requestedRequestEditId = null;

    if (!request || !this.canEditRequest(request)) {
      this.showToast('ამ განცხადების თარიღის შეცვლა აღარ შეიძლება', 'err');
      return;
    }

    this.tab = 'requests';
    this.tabChosen = true;
    this.editingRequestId = requestId;
    this.cdr.detectChanges();

    if (this.isBrowser) {
      requestAnimationFrame(() => {
        document.getElementById(`parcel-${requestId}`)?.scrollIntoView({
          behavior: 'smooth',
          block: 'center'
        });
      });
    }
  }

  closeEditRequest(): void {
    this.editingRequestId = null;
    this.cdr.detectChanges();
  }

  onRequestSaved(updated: any): void {
    this.userRequests = this.userRequests.map(r =>
      r._id === updated._id ? { ...r, ...updated } : r
    );
    this.editingRequestId = null;
    this.showToast('✅ განცხადება განახლდა');
    this.cdr.detectChanges();
  }

  /** 🐞 გასწორებულია: წაშლა მხოლოდ pending განცხადებაზე (მძღოლის პროფილის ანალოგიურად) */
  canDeleteRequest(request: ParcelRequest): boolean {
    return !request.status || request.status === 'pending';
  }

  deleteRequest(requestId: string): void {
    this.askConfirm({
      title: 'განცხადების წაშლა',
      message: 'დარწმუნებული ხართ, რომ გსურთ ამ განცხადების წაშლა? უკან დაბრუნება შეუძლებელი იქნება.',
      okLabel: '🗑️ წაშლა',
      danger: true,
      onOk: () => this.doDeleteRequest(requestId)
    });
  }

  private doDeleteRequest(requestId: string): void {
    this.deletingRequestId = requestId;
    this.cdr.detectChanges();

    this.parcelService.deleteParcelRequest(requestId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
      next: (res) => {
        this.deletingRequestId = null;

        if (res.success) {
          this.userRequests = this.userRequests.filter(r => r._id !== requestId);
          this.showToast('განცხადება წაიშალა');
        } else {
          this.showToast('❌ ' + (res.message ?? 'განცხადების წაშლა ვერ მოხერხდა'), 'err');
        }

        this.cdr.detectChanges();
      },
      error: (err) => {
        this.deletingRequestId = null;
        this.showToast('❌ ' + (err.error?.message || 'განცხადების წაშლა ვერ მოხერხდა'), 'err');
      }
    });
  }

  // ============================================================
  // 🚪 გამოსვლა
  // ============================================================
  logout(): void {
    this.showLogoutConfirm = true;
  }

  onLogoutConfirmed(): void {
    this.showLogoutConfirm = false;
    this.socketService.disconnect?.();
    this.smsService.clearAuthToken();
    this.smsService.clearState();
    this.router.navigate(['/login']);
  }

  // ============================================================
  // 🗑️ ანგარიშის წაშლა
  // ============================================================
  openDeleteConfirm(): void {
    this.deleteAccountError = null;
    this.showDeleteAccountModal = true;
    this.cdr.detectChanges();
  }

  onDeleteAccountCancelled(): void {
    this.showDeleteAccountModal = false;
    this.deleteAccountError = null;
    this.cdr.detectChanges();
  }

  onDeleteAccountConfirmed(): void {
    this.deleteAccount();
  }

  private deleteAccount(): void {
    this.isDeletingAccount = true;
    this.deleteAccountError = null;
    this.cdr.detectChanges();

    this.smsService.deleteAccount()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
      next: () => {
        this.isDeletingAccount = false;
        this.socketService.disconnect?.();
        this.smsService.clearAuthToken();
        this.smsService.clearState();
        this.showDeleteAccountModal = false;
        this.router.navigate(['/login']);
      },
      error: (err) => {
        this.isDeletingAccount = false;
        this.deleteAccountError = err.error?.message || 'ანგარიშის წაშლა ვერ მოხერხდა';
        this.cdr.detectChanges();
      }
    });
  }

  private markFormAsTouched(): void {
    Object.values(this.profileForm.controls).forEach(control => control.markAsTouched());
  }
}
