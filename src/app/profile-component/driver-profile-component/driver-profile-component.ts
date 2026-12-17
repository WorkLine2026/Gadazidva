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
import {
  ParcelService, DriverTrip, PickupOffer, TripPickupRequest, HandoverPhoto, ParcelRequest
} from '../../services/Parcel.service';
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

import { EditParcelFormComponent } from '../edit-parcel-form-component/edit-parcel-form-component';
// ✏️ მგზავრობის რედაქტირების ფორმა (პირდაპირ ბარათში)
import { EditTripFormComponent } from '../edit-trip-form-component/edit-trip-form-component';



// 📦 დაემატა 'sent' — მძღოლის მიერ გაგზავნილი ნივთები
type ProfileTab = 'new' | 'active' | 'trips' | 'sent' | 'history';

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
  'trip_pickup_request',
  'trip_pickup_request_accepted',
  'trip_pickup_request_rejected'
];

@Component({
  selector: 'app-driver-profile',
  templateUrl: './driver-profile-component.html',
  styleUrls: ['./driver-profile-component.scss'],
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
    EditTripFormComponent,
  ]
})
export class DriverProfileComponent implements OnInit, OnDestroy {
  userId = '';
  firstName = '';
  lastName = '';
  email = '';
  phone = '';
  personalNumber = '';
  phoneVerified = false;

  carModel = '';
  carPlate = '';
  driverLicenseNumber = '';

  profileForm!: FormGroup;
  isEditing = false;
  isSaving = false;
  isLoading = false;
  errorMessage: string | null = null;

  // ✅ აქტიური ტაბი (ავტომატურად ირჩევა პირველი ჩატვირთვისას)
  tab: ProfileTab = 'new';
  private tabChosen = false;
  private initialLoads = 0;

  driverTrips: DriverTrip[] = [];
  isLoadingTrips = false;
  deletingTripId: string | null = null;

  // ✏️ რომელი მგზავრობა რედაქტირდება ამჟამად (ბარათი ფორმად გადაიქცევა)
  editingTripId: string | null = null;
  private requestedTripEditId: string | null = null;
  private tripsLoaded = false;

  showConversations = false;
  showChatModal = false;
  selectedConversation: Conversation | null = null;
  unreadCount = 0;

  incomingOffers: PickupOffer[] = [];
  inProgressOffers: PickupOffer[] = [];
  pickedUpCompleted: PickupOffer[] = [];

  // მძღოლის მიერ გაგზავნილი pickup-offer-ები, სენდერის მიერ უარყოფილი
  rejectedPickupOffers: PickupOffer[] = [];
  dismissingOfferId: string | null = null;

  // ტრიპზე მოსული ნივთის მოთხოვნები (გამგზავნი → მძღოლის trip)
  incomingTripRequests: TripPickupRequest[] = [];   // pending
  rejectedTripRequests: TripPickupRequest[] = [];   // მძღოლის მიერ უარყოფილი
  respondingTripRequestId: string | null = null;
  dismissingRequestId: string | null = null;

  respondingOfferId: string | null = null;
  completingOfferId: string | null = null;

  // 📦 მძღოლის მიერ გაგზავნილი ნივთები (მძღოლი, როგორც გამგზავნი)
  mySentRequests: ParcelRequest[] = [];   // ჩემი განცხადებები (ჯერ არ მიწოდებული)
  sentCompleted: PickupOffer[] = [];      // ჩემი გაგზავნილი და მიწოდებული ნივთები
  isLoadingSent = false;
  deletingParcelId: string | null = null;
  confirmingSenderOfferId: string | null = null;

  // ✏️ რომელი განცხადება რედაქტირდება ამჟამად (ბარათი ფორმად გადაიქცევა)
  editingParcelId: string | null = null;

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
  reviewTargetRole: 'driver' | 'sender' = 'sender';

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
  get newCount(): number {
    return this.incomingTripRequests.length + this.incomingOffers.length;
  }

  get activeCount(): number {
    return this.inProgressOffers.length;
  }

  get historyCount(): number {
    return this.pickedUpCompleted.length + this.rejectedPickupOffers.length + this.rejectedTripRequests.length;
  }

  /** 📦 გაგზავნილი: ჩემი განცხადებები + მიწოდებული ნივთები */
  get sentCount(): number {
    return this.mySentRequests.length + this.sentCompleted.length;
  }

  /**
   * 💰 ჯამური შემოსავალი — მხოლოდ სრულად დასრულებული (delivered) მიწოდებებიდან.
   */
  get totalEarnings(): number {
    return this.pickedUpCompleted.reduce((sum, offer) => sum + this.offerEarnings(offer), 0);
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
        const tripId = params.get('editTrip');
        if (!tripId) return;

        this.requestedTripEditId = tripId;
        this.tab = 'trips';
        this.tabChosen = true;
        if (this.tripsLoaded) this.openRequestedTripEdit();
      });

    this.loadUserData();

    this.socketService.getUnreadCount()
      .pipe(takeUntil(this.destroy$))
      .subscribe(count => {
        this.unreadCount = count;
        this.cdr.detectChanges();
      });

    this.parcelService.tripCreated()
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.loadDriverTrips());

    this.socketService.getNotifications()
      .pipe(takeUntil(this.destroy$))
      .subscribe(notifications => {
        const latest = notifications[0];
        if (!latest || latest === this.lastHandledNotification) return;

        this.lastHandledNotification = latest;

        if (PICKUP_NOTIFICATION_TYPES.includes(latest.type)) {
          this.loadPickupOffers();
          this.loadIncomingTripRequests();
          this.loadMyOutgoingOffers();
          this.loadRatingStats();
          this.loadMySent();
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

    // ✏️ ტაბის შეცვლისას ღია რედაქტირების ფორმები იხურება
    // (ფორმა მაინც ნადგურდება, ამიტომ დაბრუნებისას ძველი "ღია" მდგომარეობა არ დარჩეს)
    this.editingTripId = null;
    this.editingParcelId = null;
  }

  /** პირველი ჩატვირთვის შემდეგ ავტომატურად ვირჩევთ ყველაზე საჭირო ტაბს */
  private markLoaded(): void {
    if (this.tabChosen) return;
    this.initialLoads++;
    if (this.initialLoads < 3) return;

    this.tabChosen = true;
    if (this.newCount > 0) this.tab = 'new';
    else if (this.activeCount > 0) this.tab = 'active';
    else this.tab = 'trips';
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
          this.loadDriverTrips();
          this.loadPickupOffers();
          this.loadIncomingTripRequests();
          this.loadMyOutgoingOffers();
          this.loadRatingStats();
          this.loadMySent();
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

  private loadDriverTrips(): void {
    // 🐞 ჩატვირთვის ინდიკატორი მხოლოდ პირველად — წინააღმდეგ შემთხვევაში
    // სიის ბლოკი ნადგურდება და ღია რედაქტირების ფორმა იკარგება
    if (this.driverTrips.length === 0) {
      this.isLoadingTrips = true;
      this.cdr.detectChanges();
    }

    this.parcelService.getDriverTrips()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
      next: (res: any) => {
        this.isLoadingTrips = false;
        this.driverTrips = res.success && res.trips ? res.trips : [];
        this.tripsLoaded = true;
        this.openRequestedTripEdit();

        // თუ რედაქტირებადი მგზავრობა აღარ არსებობს ან დასრულდა/გაუქმდა — ფორმას ვხურავთ
        if (this.editingTripId) {
          const editing = this.driverTrips.find(t => t._id === this.editingTripId);
          if (!editing || !this.canEditTrip(editing)) {
            this.editingTripId = null;
          }
        }

        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isLoadingTrips = false;
        this.driverTrips = [];
        this.tripsLoaded = true;
        this.editingTripId = null;
        console.error('Error loading driver trips:', err);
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

    this.parcelService.getMyPickedUpCompleted()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
      next: (res) => {
        this.pickedUpCompleted = res.success && res.offers ? res.offers : [];
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.pickedUpCompleted = [];
        console.error('Error loading picked-up-completed offers:', err);
        this.cdr.detectChanges();
      }
    });
  }

  private loadMyOutgoingOffers(): void {
    this.parcelService.getMyOutgoingPickupOffers()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
      next: (res) => {
        const all = res.success && res.offers ? res.offers : [];
        this.rejectedPickupOffers = all.filter(o => o.status === 'rejected');
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.rejectedPickupOffers = [];
        console.error('Error loading my outgoing pickup offers:', err);
        this.cdr.detectChanges();
      }
    });
  }

  private loadIncomingTripRequests(): void {
    this.parcelService.getIncomingTripRequests()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
      next: (res) => {
        const all = res.success && res.requests ? res.requests : [];
        this.incomingTripRequests = all.filter(r => r.status === 'pending');
        this.rejectedTripRequests = all.filter(r => r.status === 'rejected');
        this.markLoaded();
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.incomingTripRequests = [];
        this.rejectedTripRequests = [];
        console.error('Error loading incoming trip requests:', err);
        this.markLoaded();
        this.cdr.detectChanges();
      }
    });
  }

  // ============================================================
  // 📦 გაგზავნილი ნივთები (მძღოლი, როგორც გამგზავნი)
  // ============================================================
  private loadMySent(): void {
    // 🐞 ჩატვირთვის ინდიკატორი მხოლოდ პირველად — რომ ღია რედაქტირების ფორმა არ განადგურდეს
    if (this.mySentRequests.length === 0 && this.sentCompleted.length === 0) {
      this.isLoadingSent = true;
      this.cdr.detectChanges();
    }

    let pending = 2;
    const done = () => {
      pending--;
      if (pending === 0) {
        this.isLoadingSent = false;

        // თუ რედაქტირებადი განცხადება აღარ არის pending ან აღარ არსებობს — ფორმას ვხურავთ
        if (this.editingParcelId) {
          const editing = this.mySentRequests.find(p => p._id === this.editingParcelId);
          if (!editing || !this.canEditParcel(editing)) {
            this.editingParcelId = null;
          }
        }

        this.cdr.detectChanges();
      }
    };

    // ჩემი განცხადებები (მიწოდებულები ცალკე სექციაში ჩანს)
    this.parcelService.getUserRequests()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
      next: (res) => {
        const all = res.success && res.requests ? res.requests : [];
        this.mySentRequests = all.filter(r => r.status !== 'delivered');
        done();
      },
      error: (err) => {
        this.mySentRequests = [];
        console.error('Error loading my parcel requests:', err);
        done();
      }
    });

    // ჩემი გაგზავნილი და მიწოდებული ნივთები
    this.parcelService.getMySentCompleted()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
      next: (res) => {
        this.sentCompleted = res.success && res.offers ? res.offers : [];
        done();
      },
      error: (err) => {
        this.sentCompleted = [];
        console.error('Error loading sent-completed offers:', err);
        done();
      }
    });
  }

  parcelStatusLabel(status: string | undefined): string {
    switch (status) {
      case 'accepted':   return '✅ მძღოლი დათანხმდა';
      case 'in-transit': return '🚚 გზაშია';
      case 'delivered':  return '📬 მიწოდებულია';
      case 'pending':
      default:           return '⏳ ელოდება მძღოლს';
    }
  }

  // 🧭 სტატუსის ხაზი (განცხადების ცხოვრების ციკლი)
  readonly parcelSteps = ['გამოქვეყნდა', 'მძღოლი', 'გზაშია', 'მიწოდებული'];

  parcelStatusKey(status: string | undefined): string {
    return status || 'pending';
  }

  parcelStep(status: string | undefined): number {
    switch (status) {
      case 'accepted':   return 2;
      case 'in-transit': return 3;
      case 'delivered':  return 4;
      default:           return 1;
    }
  }

  initialsOf(person: any): string {
    if (!person) return '?';
    return `${(person.firstName || '').charAt(0)}${(person.lastName || '').charAt(0)}`.toUpperCase() || '?';
  }

  /** 🔎 განცხადების დეტალების გვერდი — route შეუსაბამე შენს routing-ს */
  viewParcelDetails(parcelId: string): void {
    if (!parcelId) return;
    this.router.navigate(['/request', parcelId]);
  }

  // ============================================================
  // ✏️ განცხადების რედაქტირება (ბარათი ფორმად გადაიქცევა)
  // ============================================================
  /** რედაქტირება შეიძლება მხოლოდ სანამ მძღოლი არ დათანხმებულა */
  canEditParcel(parcel: ParcelRequest): boolean {
    return !parcel.status || parcel.status === 'pending';
  }

  openEditParcel(parcel: ParcelRequest): void {
    if (!parcel._id) return;
    this.editingParcelId = parcel._id;
    this.cdr.detectChanges();
  }

  closeEditParcel(): void {
    this.editingParcelId = null;
    this.cdr.detectChanges();
  }

  onParcelSaved(updated: ParcelRequest): void {
    this.mySentRequests = this.mySentRequests.map(p =>
      p._id === updated._id ? { ...p, ...updated } : p
    );
    this.editingParcelId = null;
    this.showToast('✅ განცხადება განახლდა');
    this.cdr.detectChanges();
  }

  canDeleteParcel(parcel: ParcelRequest): boolean {
    return !parcel.status || parcel.status === 'pending';
  }

  deleteParcel(parcel: ParcelRequest): void {
    if (!parcel._id) return;
    const id = parcel._id;
    this.askConfirm({
      title: 'განცხადების წაშლა',
      message: 'დარწმუნებული ხართ, რომ გსურთ ამ განცხადების წაშლა? უკან დაბრუნება შეუძლებელი იქნება.',
      okLabel: '🗑️ წაშლა',
      danger: true,
      onOk: () => this.doDeleteParcel(id)
    });
  }

  private doDeleteParcel(parcelId: string): void {
    this.deletingParcelId = parcelId;
    this.cdr.detectChanges();

    this.parcelService.deleteParcelRequest(parcelId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
      next: (res) => {
        this.deletingParcelId = null;
        if (res.success) {
          this.mySentRequests = this.mySentRequests.filter(p => p._id !== parcelId);
          this.showToast('განცხადება წაიშალა');
        } else {
          this.showToast('❌ ' + (res.message ?? 'წაშლა ვერ მოხერხდა'), 'err');
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.deletingParcelId = null;
        this.showToast('❌ ' + (err.error?.message || 'წაშლა ვერ მოხერხდა'), 'err');
      }
    });
  }

  /** გამგზავნი (მძღოლი) ადასტურებს, რომ ნივთი მიიღო */
  confirmSenderComplete(offer: PickupOffer): void {
    this.confirmingSenderOfferId = offer._id;
    this.cdr.detectChanges();

    this.parcelService.confirmPickupCompleteBySender(offer._id)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
      next: (res) => {
        this.confirmingSenderOfferId = null;
        if (res.success) {
          this.showToast('✅ მიწოდება დადასტურდა');
          this.loadPickupOffers();
          this.loadMySent();
        } else {
          this.showToast('❌ ' + (res.message || 'ოპერაცია ვერ შესრულდა'), 'err');
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.confirmingSenderOfferId = null;
        this.showToast('❌ ' + (err.error?.message || 'ოპერაცია ვერ შესრულდა'), 'err');
      }
    });
  }

  // ============================================================
  // pickup-offer: პასუხი / წაშლა / დასრულება
  // ============================================================
  confirmRejectOffer(offer: PickupOffer): void {
    this.askConfirm({
      title: 'უარყოფა?',
      message: 'ნამდვილად გსურთ ამ ნივთის წაღების უარყოფა?',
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
          // მძღოლის საკუთარი განცხადების სტატუსიც შეიძლება შეცვლილიყო
          this.loadMySent();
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

  dismissRejectedOffer(offer: PickupOffer): void {
    this.dismissingOfferId = offer._id;
    this.cdr.detectChanges();

    this.parcelService.deletePickupOffer(offer._id)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
      next: (res) => {
        this.dismissingOfferId = null;
        if (res.success) {
          this.rejectedPickupOffers = this.rejectedPickupOffers.filter(o => o._id !== offer._id);
        } else {
          this.showToast('❌ ' + (res.message || 'წაშლა ვერ მოხერხდა'), 'err');
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.dismissingOfferId = null;
        this.showToast('❌ ' + (err.error?.message || 'წაშლა ვერ მოხერხდა'), 'err');
      }
    });
  }

  markDriverComplete(offer: PickupOffer): void {
    if (!this.hasMyPhoto(offer, 'delivery')) {
      this.showToast('📷 დასრულებამდე გადაუღე ჩაბარების ფოტო', 'err');
      return;
    }

    this.completingOfferId = offer._id;
    this.cdr.detectChanges();

    this.parcelService.markPickupCompleteByDriver(offer._id)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
      next: (res) => {
        this.completingOfferId = null;
        if (res.success) {
          const fullyDelivered = (res.data as any)?.status === 'delivered';
          this.showToast(fullyDelivered
            ? '✅ მიწოდება დასრულდა — თანხა დაემატა შემოსავალს'
            : '✅ დასრულებულია — ველოდებით გამგზავნის დადასტურებას');
          this.loadPickupOffers();
          this.loadDriverTrips();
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
  // 💰 შემოსავალი
  // ============================================================
  offerEarnings(offer: PickupOffer): number {
    const parcel = this.parcelOf(offer);
    const value = Number(parcel?.value);
    return Number.isFinite(value) && value > 0 ? value : 0;
  }

  // ============================================================
  // 📸 აღების / ჩაბარების ფოტოები
  // ============================================================
  myRoleIn(offer: PickupOffer): 'driver' | 'sender' {
    return this.isCurrentUserDriver(offer) ? 'driver' : 'sender';
  }

  hasMyPhoto(offer: PickupOffer, stage: 'pickup' | 'delivery'): boolean {
    const me = this.myRoleIn(offer);
    return !!offer.handoverPhotos?.some(p => p.stage === stage && p.by === me);
  }

  hasPhotoBy(offer: PickupOffer, stage: 'pickup' | 'delivery', by: 'driver' | 'sender'): boolean {
    return !!offer.handoverPhotos?.some(p => p.stage === stage && p.by === by);
  }

  onPhotosChanged(offer: PickupOffer, photos: HandoverPhoto[]): void {
    offer.handoverPhotos = photos;
    this.cdr.detectChanges();
  }

  // ============================================================
  // ⭐ შეფასების სისტემა
  // ============================================================
  /** მძღოლი აფასებს გამგზავნს (წაღებული ნივთები) */
  openReview(offer: PickupOffer): void {
    const sender = this.senderOf(offer);
    this.reviewOfferId = offer._id;
    this.reviewTargetName = sender ? `${sender.firstName} ${sender.lastName}` : 'გამგზავნი';
    this.reviewTargetRole = 'sender';
    this.showReviewModal = true;
    this.cdr.detectChanges();
  }

  /** მძღოლი (როგორც გამგზავნი) აფასებს სხვა მძღოლს (გაგზავნილი ნივთები) */
  openReviewForDriver(offer: PickupOffer): void {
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
    this.loadMySent();
    this.loadRatingStats();
    this.showToast('✅ მადლობა შეფასებისთვის!');
  }

  hasReviewed(offer: PickupOffer): boolean {
    return !!offer.reviewedByDriver;
  }

  hasReviewedAsSender(offer: PickupOffer): boolean {
    return !!offer.reviewedBySender;
  }

  // ============================================================
  // trip pickup request: პასუხი / წაშლა
  // ============================================================
  confirmRejectTripRequest(request: TripPickupRequest): void {
    this.askConfirm({
      title: 'უარყოფა?',
      message: 'ნამდვილად გსურთ ამ მოთხოვნის უარყოფა?',
      okLabel: '❌ უარყოფა',
      danger: true,
      onOk: () => this.respondToTripRequest(request, false)
    });
  }

  respondToTripRequest(request: TripPickupRequest, accept: boolean): void {
    this.respondingTripRequestId = request._id;
    this.cdr.detectChanges();

    this.parcelService.respondToTripPickupRequest(request._id, accept)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
      next: (res) => {
        this.respondingTripRequestId = null;
        if (res.success) {
          this.loadIncomingTripRequests();
          this.loadPickupOffers();
          // დათანხმებულ შეკვეთას მგზავრობის ბარათზე გავლენა აქვს (მარშრუტი/ფასი იბლოკება)
          this.loadDriverTrips();
          if (accept) this.tab = 'active';
          this.showToast(accept
            ? '✅ დათანხმდით — გამომგზავნმა შეტყობინება მიიღო'
            : 'მოთხოვნა უარყოფილია — გამომგზავნმა შეტყობინება მიიღო');
        } else {
          this.showToast('❌ ' + (res.message || 'ოპერაცია ვერ შესრულდა'), 'err');
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.respondingTripRequestId = null;
        this.showToast('❌ ' + (err.error?.message || 'ოპერაცია ვერ შესრულდა'), 'err');
      }
    });
  }

  dismissRejectedTripRequest(request: TripPickupRequest): void {
    this.dismissingRequestId = request._id;
    this.cdr.detectChanges();

    this.parcelService.deleteMyTripPickupRequest(request._id)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
      next: (res) => {
        this.dismissingRequestId = null;
        if (res.success) {
          this.rejectedTripRequests = this.rejectedTripRequests.filter(r => r._id !== request._id);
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
  // populate helper-ები
  // ============================================================
  senderOfTripRequest(request: TripPickupRequest): any {
    return typeof request.senderId === 'object' ? request.senderId : null;
  }

  tripOf(request: TripPickupRequest): any {
    return typeof request.tripId === 'object' ? request.tripId : null;
  }

  driverOf(offer: PickupOffer): any {
    return typeof offer.driverId === 'object' ? offer.driverId : null;
  }

  senderOf(offer: PickupOffer): any {
    return typeof offer.senderId === 'object' ? offer.senderId : null;
  }

  parcelOf(offer: PickupOffer): any {
    return typeof offer.parcelId === 'object' ? offer.parcelId : null;
  }

  isCurrentUserDriver(offer: PickupOffer): boolean {
    const d = this.driverOf(offer);
    const driverId = d ? d._id : offer.driverId;
    return String(driverId) === String(this.userId);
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
    this.carModel = user.carModel ?? '';
    this.carPlate = user.carPlate ?? '';
    this.driverLicenseNumber = user.driverLicenseNumber ?? '';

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
      personalNumber: this.personalNumber,
      carModel: this.carModel,
      carPlate: this.carPlate,
      driverLicenseNumber: this.driverLicenseNumber
    });
  }

  private initProfileForm(): void {
    this.profileForm = this.fb.group({
      firstName: [this.firstName, [Validators.required, Validators.minLength(2)]],
      lastName: [this.lastName, [Validators.required, Validators.minLength(2)]],
      email: [this.email, [Validators.required, Validators.email]],
      personalNumber: [{ value: this.personalNumber, disabled: true }],
      carModel: [this.carModel, [Validators.required]],
      carPlate: [this.carPlate, [Validators.required, Validators.pattern(/^[A-Z]{2}-\d{3}-[A-Z]{2}$/i)]],
      driverLicenseNumber: [this.driverLicenseNumber, [Validators.required]]
    });
  }

  getUserInitials(): string {
    return `${this.firstName.charAt(0)}${this.lastName.charAt(0)}`.toUpperCase() || '?';
  }

  getRoleLabel(): string {
    return 'მძღოლი';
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

  private tripEarningsNumber(trip: DriverTrip): number {
    if (!trip.acceptedShippings || trip.acceptedShippings.length === 0) return 0;
    return trip.acceptedShippings.reduce((sum, shipping) => {
      const weight = shipping.parcelDetails?.weight || 0;
      const price = trip.pricePerKg || 0;
      return sum + weight * price;
    }, 0);
  }

  getTripEarnings(trip: DriverTrip): string {
    return `${this.tripEarningsNumber(trip).toFixed(2)} ₾`;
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
    const recipientId = conversation.userId && !conversation.userId.startsWith('unknown_')
      ? conversation.userId
      : ((conversation as any).recipientId || (conversation as any).otherUserId || '');

    this.selectedConversation = {
      ...conversation,
      userId: recipientId
    };

    if (recipientId) {
      this.socketService.registerConversationMeta(
        conversation.conversationId,
        recipientId,
        conversation.userName
      );
    }

    this.showChatModal = true;
    this.showConversations = false;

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

  openPickupFlow(): void {
    this.router.navigate(['/pickup']);
  }

  openSendFlow(): void {
    this.router.navigate(['/send']);
  }

  viewTripDetails(tripId: string): void {
    this.router.navigate(['/trip', tripId]);
  }

  private openRequestedTripEdit(): void {
    const tripId = this.requestedTripEditId;
    if (!tripId) return;

    const trip = this.driverTrips.find(item => item._id === tripId);
    this.requestedTripEditId = null;

    if (!trip || !this.canEditTrip(trip)) {
      this.showToast('ეს მგზავრობა ვეღარ რედაქტირდება', 'err');
      return;
    }

    this.tab = 'trips';
    this.tabChosen = true;
    this.editingTripId = tripId;
    this.cdr.detectChanges();

    if (this.isBrowser) {
      requestAnimationFrame(() => {
        document.getElementById(`trip-${tripId}`)?.scrollIntoView({
          behavior: 'smooth',
          block: 'center'
        });
      });
    }
  }
  // ============================================================
  // ✏️ მგზავრობის რედაქტირება (ბარათი ფორმად გადაიქცევა)
  // ============================================================
  /** რედაქტირება შეიძლება მხოლოდ სანამ მგზავრობა გაუქმებული/დასრულებული არ არის */
  canEditTrip(trip: DriverTrip): boolean {
    return trip.status !== 'completed' && trip.status !== 'cancelled';
  }

  openEditTrip(trip: DriverTrip): void {
    if (!trip._id) return;
    this.editingTripId = trip._id;
    this.cdr.detectChanges();
  }

  closeEditTrip(): void {
    this.editingTripId = null;
    this.cdr.detectChanges();
  }

  onTripSaved(updated: DriverTrip): void {
    this.driverTrips = this.driverTrips.map(t =>
      t._id === updated._id ? { ...t, ...updated } : t
    );
    this.editingTripId = null;
    this.showToast('✅ მგზავრობა განახლდა');
    this.cdr.detectChanges();
  }

  /** 🐞 გასწორებულია: მგზავრობა, რომელზეც უკვე არის დათანხმებული შეკვეთა, ვერ წაიშლება */
  canDeleteTrip(trip: DriverTrip): boolean {
    return !(trip.acceptedShippings && trip.acceptedShippings.length > 0);
  }

  deleteTrip(tripId: string): void {
    this.askConfirm({
      title: 'მგზავრობის წაშლა',
      message: 'დარწმუნებული ხართ, რომ გსურთ ამ მგზავრობის წაშლა? უკან დაბრუნება შეუძლებელი იქნება.',
      okLabel: '🗑️ წაშლა',
      danger: true,
      onOk: () => this.doDeleteTrip(tripId)
    });
  }

  private doDeleteTrip(tripId: string): void {
    this.deletingTripId = tripId;
    this.cdr.detectChanges();

    this.parcelService.deleteTrip(tripId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
      next: (res) => {
        this.deletingTripId = null;

        if (res.success) {
          this.driverTrips = this.driverTrips.filter(t => t._id !== tripId);
          this.showToast('მგზავრობა წაიშალა');
        } else {
          this.showToast('❌ ' + (res.message ?? 'მგზავრობის წაშლა ვერ მოხერხდა'), 'err');
        }

        this.cdr.detectChanges();
      },
      error: (err) => {
        this.deletingTripId = null;
        this.showToast('❌ ' + (err.error?.message || 'მგზავრობის წაშლა ვერ მოხერხდა'), 'err');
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
