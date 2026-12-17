import {
  Component, OnInit, OnDestroy, ChangeDetectorRef,
  ViewChild, TemplateRef, ViewContainerRef, EmbeddedViewRef,
  Renderer2, PLATFORM_ID, Inject, HostListener
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subject } from 'rxjs';
import { takeUntil, finalize } from 'rxjs/operators';
import { ParcelService, DriverTrip } from '../../services/Parcel.service';
import { SmsVerificationService } from '../../services/smsverifikation.service';
import { PricingService, RouteInfo } from '../../services/pricing.service';
import { ChatModalImprovedComponent } from '../../chat/chat-modal-component/chat-modal-component';
import { SeoService } from '../../services/seo.service';
import { UserProfileModalComponent } from '../../profile-component/user-profile-modal-component/user-profile-modal-component';

@Component({
  selector: 'app-trip-detail',
  standalone: true,
  imports: [CommonModule, FormsModule, ChatModalImprovedComponent, UserProfileModalComponent],
  templateUrl: './trip-detail-component.html',
  styleUrls: ['./trip-detail-component.scss']
})
export class TripDetailComponent implements OnInit, OnDestroy {
  isLoading = false;
  errorMessage = '';
  isAuthenticated = false;
  trip: DriverTrip | null = null;

  isChatOpen = false;
  currentUserId = '';

  // 👤 მძღოლის პროფილის მოდალი
  isProfileOpen = false;

  lightboxOpen = false;
  lightboxIndex = 0;

  isSendingPickupRequest = false;
  pickupRequestSent = false;

  // 💰 ფასის დეტალები (იგივე ლოგიკა, რაც pickup-parcel-ში)
  readonly SAMPLE_WEIGHTS: number[] = [5, 10, 20];
  pricingLoaded = false;
  routeInfo: RouteInfo = { status: 'incomplete' };

  // 🔔 Toast (alert-ის ნაცვლად) — შეიძლება ჰქონდეს მოქმედების ღილაკი
  toast: {
    text: string;
    type: 'ok' | 'err';
    actionLabel?: string;
    action?: () => void;
  } | null = null;
  private toastTimer: any = null;

  @ViewChild('chatPortal') chatPortalTemplate!: TemplateRef<any>;
  private chatPortalView: EmbeddedViewRef<any> | null = null;

  @ViewChild('profilePortal') profilePortalTemplate!: TemplateRef<any>;
  private profilePortalView: EmbeddedViewRef<any> | null = null;
  private viewportResizeHandler = () => this.updateChatViewportHeight();

  private isBrowser: boolean;

  private destroy$ = new Subject<void>();
  public router: Router;

  constructor(
    private route: ActivatedRoute,
    router: Router,
    private parcelService: ParcelService,
    private smsService: SmsVerificationService,
    private pricing: PricingService,
    private cdr: ChangeDetectorRef,
    private vcRef: ViewContainerRef,
    private renderer: Renderer2,
    private seo: SeoService,
    @Inject(PLATFORM_ID) platformId: Object
  ) {
    this.router = router;
    this.isBrowser = isPlatformBrowser(platformId);
  }

  ngOnInit(): void {
    this.isAuthenticated = this.smsService.isAuthenticated();

    if (this.isAuthenticated) {
      const user = this.smsService.getCurrentUser();
      this.currentUserId = user?._id || '';
    }

    this.route.params
      .pipe(takeUntil(this.destroy$))
      .subscribe(params => {
        const tripId = params['id'];
        if (tripId) {
          this.loadTrip(tripId);
        } else {
          console.error('❌ tripId არ მოვიდა route-დან. params:', params);
          this.errorMessage = 'არასწორი ბმული — მგზავრობის ID ვერ მოიძებნა';
          this.cdr.detectChanges();
          this.seo.update({
            title: 'გვერდი ვერ მოიძებნა | გგზავნა',
            description: 'მოთხოვნილი გვერდი არ არსებობს ან წაშლილია.',
            noindex: true
          });
        }
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    this.unmountChatFromBody();
    this.unmountProfileFromBody();
    clearTimeout(this.toastTimer);

    if (!this.isBrowser) {
      return;
    }

    if (window.visualViewport) {
      window.visualViewport.removeEventListener('resize', this.viewportResizeHandler);
      window.visualViewport.removeEventListener('scroll', this.viewportResizeHandler);
    }
    document.body.style.overflow = '';
    document.body.style.position = '';
    document.body.style.width = '';
    document.body.style.top = '';
  }

  // ===================== 🔔 TOAST =====================

  private showToast(
    text: string,
    type: 'ok' | 'err' = 'ok',
    actionLabel?: string,
    action?: () => void
  ): void {
    this.toast = { text, type, actionLabel, action };
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toast = null;
      this.cdr.detectChanges();
    }, action ? 8000 : 3200);
    this.cdr.detectChanges();
  }

  onToastAction(): void {
    const run = this.toast?.action;
    this.closeToast();
    run?.();
  }

  closeToast(): void {
    clearTimeout(this.toastTimer);
    this.toast = null;
    this.cdr.detectChanges();
  }

  // ===================== ⌨️ KEYBOARD =====================

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.lightboxOpen) {
      this.closeLightbox();
    } else if (this.isProfileOpen) {
      this.closeProfile();
    }
  }

  @HostListener('document:keydown.arrowright')
  onArrowRight(): void {
    if (this.lightboxOpen) this.nextImage();
  }

  @HostListener('document:keydown.arrowleft')
  onArrowLeft(): void {
    if (this.lightboxOpen) this.prevImage();
  }

  private loadTrip(tripId: string): void {
    this.isLoading = true;
    this.errorMessage = '';
    this.cdr.detectChanges();

    this.parcelService.getTripDetails(tripId)
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => {
          this.isLoading = false;
          this.cdr.detectChanges();
        })
      )
      .subscribe({
        next: (res) => {
          if (res.success && res.data) {
            this.trip = res.data;
            this.setSeoForTrip(res.data);
            this.loadPricing(res.data);
          } else {
            this.errorMessage = res.message || 'მგზავრობა ვერ მოიძებნა';
            this.seo.update({
              title: 'მგზავრობა ვერ მოიძებნა | გგზავნა',
              description: 'მოთხოვნილი მგზავრობა არ არსებობს ან წაშლილია.',
              noindex: true
            });
          }
          this.cdr.detectChanges();
        },
        error: (err) => {
          console.error('❌ მგზავრობის ჩატვირთვის შეცდომა:', err);
          if (err.status === 404) {
            this.errorMessage = 'ასეთი მგზავრობა არ არსებობს';
          } else if (err.status === 401) {
            this.errorMessage = 'მგზავრობის ნახვა შესაძლებელია მხოლოდ დალოგინების შემდეგ';
          } else if (err.status === 0) {
            this.errorMessage = 'სერვერთან კავშირი ვერ დამყარდა';
          } else {
            this.errorMessage = 'მგზავრობის ჩატვირთვა ვერ ხერხდა (კოდი: ' + err.status + ')';
          }

          this.seo.update({
            title: 'გვერდი ვერ მოიძებნა | გგზავნა',
            description: 'მოთხოვნილი გვერდი ამჟამად მიუწვდომელია.',
            noindex: true
          });

          this.cdr.detectChanges();
        }
      });
  }

  private setSeoForTrip(trip: DriverTrip): void {
    const from = trip.from || '';
    const to = trip.to || '';
    const pricePerKg = trip.pricePerKg ?? '';
    const availableSpace = trip.availableSpace ?? '';
    const url = `https://ggzavna.ge/trip/${trip._id}`;

    // 💰 „შეთანხმებით“ ფასზე description-ში ცარიელი „₾/კგ“ აღარ ჩანს
    const negotiable = this.isPriceNegotiable;
    const priceText = negotiable ? 'ფასი შეთანხმებით' : `ფასი: ${pricePerKg} ₾/კგ`;

    const title = `მგზავრობა ${from}-დან ${to}-ში — ტვირთის გადაზიდვა | გგზავნა`;
    const description =
      `მძღოლი მიემგზავრება ${from}-დან ${to}-ში და იღებს ამანათებს. ` +
      `თავისუფალი ადგილი: ${availableSpace} კგ, ${priceText}.`;

    this.seo.update({
      title,
      description,
      url,
      image: trip.images?.[0],
      type: 'article'
    });

    this.seo.setJsonLd({
      '@context': 'https://schema.org',
      '@type': 'Service',
      serviceType: 'ამანათის გადაზიდვა მძღოლის მიერ',
      provider: { '@type': 'Organization', name: 'გგზავნა', url: 'https://ggzavna.ge' },
      areaServed: [
        { '@type': 'City', name: from },
        { '@type': 'City', name: to }
      ],
      // Offer მხოლოდ ფიქსირებულ ფასზე
      ...(negotiable ? {} : {
        offers: {
          '@type': 'Offer',
          price: pricePerKg,
          priceCurrency: 'GEL',
          description: '₾/კგ ტარიფი'
        }
      })
    });

    this.seo.setBreadcrumb([
      { name: 'მთავარი', url: 'https://ggzavna.ge/' },
      { name: `${from} → ${to}`, url }
    ]);
  }

  goBack(): void {
    if (!this.isBrowser) return;
    window.history.back();
  }

  get recipientIdSafe(): string {
    const driver = (this.trip as any)?.driverId;
    if (!driver) return '';
    const id = typeof driver === 'object' ? (driver._id || driver.id || '') : driver;
    return String(id).trim();
  }

  get isOwnTrip(): boolean {
    if (!this.trip || !this.currentUserId) return false;
    const recipientId = this.recipientIdSafe.toLowerCase();
    const currentId = String(this.currentUserId).trim().toLowerCase();
    return recipientId === currentId && recipientId !== '';
  }

  // ===================== 👤 PROFILE MODAL =====================

  openProfile(): void {
    if (!this.recipientIdSafe) return;

    this.isProfileOpen = true;
    if (this.isBrowser) {
      document.body.style.overflow = 'hidden';
    }

    this.cdr.detectChanges();
    this.mountProfileToBody();
  }

  closeProfile(): void {
    this.isProfileOpen = false;
    this.unmountProfileFromBody();

    if (this.isBrowser && !this.isChatOpen) {
      document.body.style.overflow = '';
    }

    this.cdr.detectChanges();
  }

  private mountProfileToBody(): void {
    if (!this.isBrowser) return;
    if (this.profilePortalView || !this.profilePortalTemplate) return;

    this.profilePortalView = this.vcRef.createEmbeddedView(this.profilePortalTemplate);
    this.profilePortalView.detectChanges();

    this.profilePortalView.rootNodes.forEach((node: Node) => {
      this.renderer.appendChild(document.body, node);
    });
  }

  private unmountProfileFromBody(): void {
    if (!this.profilePortalView) return;

    this.profilePortalView.destroy();
    this.profilePortalView = null;
  }

  // ===================== CHAT =====================

  openChat(): void {
    if (!this.isAuthenticated) {
      this.showToast('⚠️ შეტყობინების გასაგზავნად გთხოვთ დალოგინდეთ', 'err');
      this.router.navigate(['/login']);
      return;
    }
    if (this.isOwnTrip) {
      this.showToast('⚠️ საკუთარ მგზავრობაზე შეტყობინებას ვერ გააგზავნით', 'err');
      return;
    }

    this.isChatOpen = true;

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

  closeChat(): void {
    this.isChatOpen = false;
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

  // ===================== 🚚 PICKUP REQUEST =====================

  /**
   * "ნივთის შეკვეთის გაგზავნა" ღილაკი.
   * წინასწარი განცხადება აღარ არის საჭირო — სერვერი თავად პოულობს
   * ან ქმნის განცხადებას და მოთხოვნა პირდაპირ მძღოლს მიდის.
   */
  sendPickupRequest(): void {
    const trip = this.trip;
    if (!trip || !trip._id) return;

    if (!this.isAuthenticated) {
      this.showToast('⚠️ მოთხოვნის გასაგზავნად გთხოვთ დალოგინდეთ', 'err');
      this.router.navigate(['/login']);
      return;
    }
    if (this.isOwnTrip) {
      this.showToast('⚠️ საკუთარ მგზავრობაზე მოთხოვნას ვერ გააგზავნით', 'err');
      return;
    }
    if (this.isSendingPickupRequest || this.pickupRequestSent) return;

    this.isSendingPickupRequest = true;
    this.cdr.detectChanges();

    this.parcelService.sendTripPickupRequest(trip._id)
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => {
          this.isSendingPickupRequest = false;
          this.cdr.detectChanges();
        })
      )
      .subscribe({
        next: (res) => {
          if (res.success) {
            this.pickupRequestSent = true;
            this.showToast('✅ მოთხოვნა გაეგზავნა მძღოლს — პასუხს შეტყობინებებში მიიღებთ');
          } else {
            this.showToast('❌ ' + (res.message || 'მოთხოვნის გაგზავნა ვერ მოხერხდა'), 'err');
          }
        },
        error: (err) => {
          const code = err?.error?.code;
          const message = err?.error?.message;

          // მოთხოვნა უკვე გაგზავნილია
          if (err?.status === 409 || code === 'REQUEST_ALREADY_SENT') {
            this.pickupRequestSent = true;
          }

          // სერვერთან კავშირის პრობლემა
          if (err?.status === 0) {
            this.showToast('❌ სერვერთან კავშირი ვერ დამყარდა', 'err');
            return;
          }

          this.showToast('❌ ' + (message || 'მოთხოვნის გაგზავნა ვერ მოხერხდა'), 'err');
        }
      });
  }

  // ===================== 🖼️ LIGHTBOX =====================

  openLightbox(index: number): void {
    this.lightboxIndex = index;
    this.lightboxOpen = true;
  }

  closeLightbox(): void {
    this.lightboxOpen = false;
  }

  nextImage(): void {
    const images = this.trip?.images;
    if (!images || images.length === 0) return;
    this.lightboxIndex = (this.lightboxIndex + 1) % images.length;
  }

  prevImage(): void {
    const images = this.trip?.images;
    if (!images || images.length === 0) return;
    this.lightboxIndex = (this.lightboxIndex - 1 + images.length) % images.length;
  }

  // ===================== 📞 CONTACT =====================

  sendEmail(): void {
    if (!this.trip || this.isOwnTrip) return;
    if (!this.isBrowser) return;

    const email = (this.trip as any).driverEmail;
    if (!email) return;
    const subject = encodeURIComponent(`მგზავრობა: ${this.trip.from} → ${this.trip.to}`);
    const body = encodeURIComponent('გამარჯობა, დაინტერესებული ვარ თქვენი მგზავრობით...');
    window.location.href = `mailto:${email}?subject=${subject}&body=${body}`;
  }

  hasEmail(): boolean {
    return !!(this.trip as any)?.driverEmail;
  }

  // ⚠️ პირადი ნომერი (personalNumber) აღარ გამოიყენება — მხოლოდ სატელეფონო ნომერი
  call(): void {
    if (!this.trip || this.isOwnTrip) return;
    if (!this.isBrowser) return;

    const phone = this.trip.senderPhone;
    if (!phone) return;
    window.location.href = `tel:${phone}`;
  }

  hasPhone(): boolean {
    return !!this.trip?.senderPhone;
  }

  // ===================== 💰 PRICING =====================

  private loadPricing(trip: DriverTrip): void {
    this.pricing.load()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: () => {
          this.pricingLoaded = true;
          this.routeInfo = this.pricing.getRouteInfo(trip.from, trip.to);
          this.cdr.detectChanges();
        },
        error: () => {
          // ტარიფების გარეშეც გვერდი მუშაობს, უბრალოდ დამატებითი ბლოკი არ ჩანს
          this.pricingLoaded = false;
        }
      });
  }

  get hasRouteInfo(): boolean {
    return this.pricingLoaded && this.routeInfo.status === 'known';
  }

  get recommendedPrice(): number | null {
    return this.hasRouteInfo ? (this.routeInfo.recommendedPerKg ?? null) : null;
  }

  get distanceKm(): number | null {
    return this.hasRouteInfo ? (this.routeInfo.distanceKm ?? null) : null;
  }

  get priceMax(): number {
    return this.pricing.MAX_PRICE_PER_KG;
  }

  get minTotalCharge(): number {
    return this.pricing.config ? this.pricing.config.minTotalCharge : 5;
  }

  get currentPrice(): number | null {
    if (this.isPriceNegotiable) return null;
    return Number(this.trip?.pricePerKg);
  }

  /** 'below' | 'above' | 'equal' | null — მძღოლის ფასი რეკომენდებულთან შედარებით */
  get priceComparison(): 'below' | 'above' | 'equal' | null {
    const rec = this.recommendedPrice;
    const cur = this.currentPrice;
    if (rec === null || cur === null) return null;
    if (Math.abs(cur - rec) < 0.005) return 'equal';
    return cur < rec ? 'below' : 'above';
  }

  /** სავარაუდო ღირებულება: წონა → ჯამი (მხოლოდ იმ წონებზე, რაც თავისუფალ ადგილში ეტევა) */
  get sampleTotals(): { weight: number; total: number }[] {
    const price = this.currentPrice;
    if (price === null || !this.pricingLoaded) return [];

    const space = Number(this.trip?.availableSpace) || Infinity;

    return this.SAMPLE_WEIGHTS
      .filter(w => w <= space)
      .map(weight => ({ weight, total: this.pricing.estimateTotal(weight, price) }))
      .filter((s): s is { weight: number; total: number } => s.total !== null);
  }

  // ===================== 🧰 HELPERS =====================

  formatDateTime(dateString: string | undefined): string {
    if (!dateString) return '—';
    try {
      const date = new Date(dateString);
      const dateStr = date.toLocaleDateString('ka-GE', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      });
      const timeStr = date.toLocaleTimeString('ka-GE', {
        hour: '2-digit',
        minute: '2-digit'
      });
      return `${dateStr} - ${timeStr}`;
    } catch {
      return '—';
    }
  }

  getTripStatusLabel(status: string | undefined): string {
    const labels: { [key: string]: string } = {
      'pending': '⏳ დაგეგმილი',
      'active': '🚗 აქტიური',
      'completed': '✅ დასრულებული',
      'cancelled': '❌ გაუქმებული'
    };
    return labels[status || 'pending'] || status || '⏳ დაგეგმილი';
  }

  getStatusColor(status: string | undefined): string {
    const colors: { [key: string]: string } = {
      'pending': '#f59e0b',
      'active': '#10b981',
      'completed': '#3b82f6',
      'cancelled': '#ef4444'
    };
    return colors[status || ''] || '#6b7280';
  }

  /** true → მძღოლმა მონიშნა „ფასი შეთანხმებით“ (pricePerKg არ არის გამოგზავნილი) */
  get isPriceNegotiable(): boolean {
    const p = this.trip?.pricePerKg;
    return p === null || p === undefined || Number(p) <= 0;
  }

  getPriceLabel(trip: DriverTrip): string {
    return this.isPriceNegotiable ? 'შეთანხმებით' : `${trip.pricePerKg} ₾/კგ`;
  }

  getTripEarnings(trip: DriverTrip): string {
    if (this.isPriceNegotiable) {
      return 'შეთანხმებით';
    }

    if (!trip.acceptedShippings || trip.acceptedShippings.length === 0) {
      return '0 ₾';
    }

    const price = Number(trip.pricePerKg) || 0;
    const total = trip.acceptedShippings.reduce((sum, shipping) => {
      const weight = shipping.parcelDetails?.weight || 0;
      return sum + weight * price;
    }, 0);

    return `${total.toFixed(2)} ₾`;
  }
}