import { Component, OnInit, OnDestroy, ChangeDetectorRef, HostListener, ElementRef } from '@angular/core';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';
import { ParcelService, ParcelRequest, ParcelSize, PriceMode } from '../../services/Parcel.service';
import { SmsVerificationService } from '../../services/smsverifikation.service';
import { MetaPixelService } from '../../services/meta-pixel.service';

type SendStep = 'details' | 'confirmation' | 'success';

interface ParcelSizeOption {
  id: ParcelSize;
  label: string;
  example: string;
  avgWeight: number;
  icon: string;
}

interface ParcelTier {
  id: ParcelSize;
  label: string;
  maxWeight: number;
  base: number;    // საწყისი ფასი (₾) = მინიმალური ფასი ამ ზომაზე
  perKm: number;   // ₾ თითო კილომეტრზე
}

interface PriceRecommendation {
  distanceKm: number;
  perKg: number;
  total: number;
}

interface PricingConfig {
  roadFactor: number;
}

interface SendParcelPayload extends Omit<ParcelRequest, 'value'> {
  value?: number;               // ნივთის ღირებულება (არასავალდებულო)
  size?: ParcelSize;
  offeredPrice: number | null;  // გაგზავნის ფასი (null = შეთანხმებით)
  priceMode: PriceMode;
  recommendedPrice?: number;
}

interface StepData {
  parcelDetails?: SendParcelPayload;
  requestId?: string;
}

@Component({
  selector: 'app-send-parcel',
  templateUrl: './send-parcel-component.html',
  styleUrls: ['./send-parcel-component.scss'],
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  providers: [ParcelService]
})
export class SendParcelComponent implements OnInit, OnDestroy {
  /**
   * 📦 გზავნილის ფასის ზომები — უნდა ემთხვეოდეს backend/utils/pricing.js-ის PARCEL_TIERS-ს.
   * ზომა წონიდან განისაზღვრება; ფასი = base + მანძილი × perKm
   */
  readonly PARCEL_TIERS: ParcelTier[] = [
    { id: 'small',  label: 'პატარა',      maxWeight: 1,        base: 5,  perKm: 0.01 },
    { id: 'medium', label: 'საშუალო',     maxWeight: 5,        base: 8,  perKm: 0.02 },
    { id: 'large',  label: 'დიდი',        maxWeight: 15,       base: 15, perKm: 0.04 },
    { id: 'xlarge', label: 'ძალიან დიდი', maxWeight: Infinity, base: 30, perKm: 0.08 }
  ];
  readonly PARCEL_XLARGE_FREE_KG = 25;  // ამ წონის ზემოთ ემატება დამატებითი ფასი
  readonly PARCEL_EXTRA_PER_KG = 1;     // ₾ თითო კგ-ზე
  readonly PARCEL_ROUND_STEP = 0.5;

  currentStep: SendStep = 'details';

  detailsForm!: FormGroup;
  stepData: StepData = {};

  isLoading: boolean = false;
  isSaving: boolean = false;
  errorMessage: string | null = null;
  successMessage: string | null = null;

  // ავტოკომპლიტი
  showFromDropdown = false;
  showToDropdown = false;
  filteredFromCities: string[] = [];
  filteredToCities: string[] = [];

  // ფოტოს ატვირთვა
  maxImages = 3;
  maxFileSizeBytes = 1 * 1024 * 1024;
  maxOriginalFileSizeBytes = 30 * 1024 * 1024;
  selectedImages: File[] = [];
  imagePreviews: string[] = [];
  imageError: string | null = null;
  isProcessingImages = false;

  // ===== ზომა და წონა =====
  sizeOptions: ParcelSizeOption[] = [
    { id: 'small',  label: 'პატარა',      example: 'საბუთები, ტელეფონი, წიგნი',    avgWeight: 0.5, icon: '✉️' },
    { id: 'medium', label: 'საშუალო',     example: 'ფეხსაცმელი, ტანსაცმლის ჩანთა', avgWeight: 3,   icon: '👟' },
    { id: 'large',  label: 'დიდი',        example: 'პატარა ტექნიკა, ჩემოდანი',     avgWeight: 10,  icon: '🧳' },
    { id: 'xlarge', label: 'ძალიან დიდი', example: 'ყუთი, ავეჯის ნაწილი',          avgWeight: 25,  icon: '📦' }
  ];
  selectedSize: ParcelSize | null = null;
  weightTouched = false; // გამგზავნმა წონა ხელით შეცვალა → ზომა მას აღარ გადააწერს

  // ===== ფასი =====
  recommendation: PriceRecommendation | null = null;
  priceTouched = false;      // გამგზავნმა ფასი ხელით შეცვალა → ავტომატურად აღარ გადაიწერება
  priceNegotiable = false;   // „ფასი შეთანხმებით"
  pricingLoaded = false;

  private pricingConfig: PricingConfig | null = null;
  private cityCoords: Record<string, [number, number]> = {};
  private lastPriceKey = '';
  private formSub?: Subscription;

  get GEORGIAN_CITIES(): string[] {
    return this.parcelService.GEORGIAN_CITIES_AND_TOWNS;
  }

  get routeSelected(): boolean {
    const raw = this.detailsForm?.getRawValue();
    return !!(raw?.from && raw?.to);
  }

  constructor(
    private fb: FormBuilder,
    private router: Router,
    private parcelService: ParcelService,
    private smsService: SmsVerificationService,
    private cdr: ChangeDetectorRef,
    private elementRef: ElementRef,
    private pixel: MetaPixelService
  ) {}

  ngOnInit(): void {
    // ფორმას ყოველთვის ვქმნით, რომ შაბლონმა undefined-ზე არ იმუშაოს
    this.initDetailsForm();

    if (!this.smsService.isAuthenticated()) {
      this.router.navigate(['/login']);
      return;
    }

    this.initializePricing();

    // ფასს ვითვლით მხოლოდ მაშინ, როცა from / to / weight შეიცვალა
    this.formSub = this.detailsForm.valueChanges.subscribe(() => {
      const raw = this.detailsForm.getRawValue();
      const key = `${raw.from}|${raw.to}|${raw.weight}`;
      if (key === this.lastPriceKey) return;
      this.lastPriceKey = key;
      this.recalcPrice();
    });
  }

  ngOnDestroy(): void {
    this.formSub?.unsubscribe();
  }

  private initDetailsForm(): void {
    this.detailsForm = this.fb.group({
      from: ['', [Validators.required]],
      to: ['', [Validators.required]],
      shipDate: ['', [Validators.required]],
      description: ['', [Validators.required]],
      weight: ['', [Validators.required, Validators.min(0.1)]],
      // ნივთის ღირებულება — არასავალდებულო
      value: ['', [Validators.min(1), Validators.max(1000000)]],
      // გაგზავნის ფასი — სავალდებულო (თუ „შეთანხმებით" არ არის არჩეული)
      offeredPrice: ['', [Validators.required, Validators.min(0.01)]],
      notes: [''],
      senderPhone: ['', [Validators.required]],
      recipientPhone: ['', [Validators.required]]
    });
  }

  // ================== ფასის გამოთვლა ==================

  private initializePricing(): void {
    // რეკომენდაცია ლოკალურად ითვლება; backend-ში pricing/config endpoint არ არსებობს.
    // უცნობ ქალაქზე რეკომენდაციას არ ვქმნით და მომხმარებელს ფასის ხელით მითითება შეუძლია.
    this.pricingConfig = { roadFactor: 1.25 };
    this.cityCoords = {
      'თბილისი': [41.7225, 44.7925],
      'ბათუმი': [41.6458, 41.6417],
      'ქუთაისი': [42.2717, 42.7056],
      'რუსთავი': [41.5436, 45.0117],
      'გორი': [41.9817, 44.1124],
      'ზუგდიდი': [42.5081, 41.8725],
      'ფოთი': [42.15, 41.6667],
      'ხაშური': [41.9975, 43.5986],
      'მარნეული': [41.4872, 44.7981],
      'ახალციხე': [41.6389, 42.9861],
      'ზესტაფონი': [42.1083, 43.0417],
      'ოზურგეთი': [41.923, 42.005],
      'ტყიბული': [42.3503, 42.9983],
      'სამტრედია': [42.1625, 42.3417],
      'სენაკი': [42.2689, 42.0678],
      'წყალტუბო': [42.3264, 42.6006],
      'თელავი': [41.9169, 45.4764],
      'გარდაბანი': [41.4608, 45.0894],
      'ქობულეთი': [41.8111, 41.7753],
      'ხონი': [42.3264, 42.4228],
      'ჭიათურა': [42.2894, 43.2836],
      'კასპი': [41.9244, 44.4189],
      'ბორჯომი': [41.8417, 43.3828],
      'ყვარელი': [41.9514, 45.8183],
      'საგარეჯო': [41.7369, 45.3258],
      'დედოფლისწყარო': [41.4639, 46.1111],
      'ლანჩხუთი': [42.0875, 42.0361],
      'ახმეტა': [42.0344, 45.2111],
      'ბოლნისი': [41.4494, 44.5419],
      'ახალქალაქი': [41.4056, 43.4861],
      'საჩხერე': [42.3397, 43.4047],
      'სოხუმი': [43.0036, 41.0192],
      'გაგრა': [43.2808, 40.2669],
      'ცხინვალი': [42.2257, 43.9701]
    };
    this.pricingLoaded = true;
    this.recalcPrice();
  }

  private recalcPrice(): void {
    const raw = this.detailsForm.getRawValue();
    this.recommendation = this.calcRecommendation(raw.from, raw.to, Number(raw.weight));

    // ხელით შეცვლილ ფასს ან „შეთანხმებით" რეჟიმს არ ვეხებით
    if (this.priceNegotiable || this.priceTouched) {
      this.cdr.detectChanges();
      return;
    }

    this.detailsForm
      .get('offeredPrice')!
      .setValue(this.recommendation ? this.recommendation.total : '', { emitEvent: false });

    this.cdr.detectChanges();
  }

  /** წონიდან ზომის განსაზღვრა (იგივე, რაც ბექზე getParcelTier) */
  private getTier(weight: number): ParcelTier {
    return this.PARCEL_TIERS.find(t => weight <= t.maxWeight) || this.PARCEL_TIERS[this.PARCEL_TIERS.length - 1];
  }

  // იგივე ფორმულა, რაც backend/utils/pricing.js-ში (calcParcelRecommendation):
  // total = base[ზომა] + მანძილი × perKm[ზომა] (+ დამატებითი ფასი 25 კგ-ს ზემოთ)
  private calcRecommendation(from: string, to: string, weight: number): PriceRecommendation | null {
    const config = this.pricingConfig;
    if (!config) return null;

    const fromName = String(from || '').trim();
    const toName = String(to || '').trim();
    if (!fromName || !toName || fromName === toName) return null;
    if (!Number.isFinite(weight) || weight <= 0) return null;

    const has = (c: string) => Object.prototype.hasOwnProperty.call(this.cityCoords, c);
    if (!has(fromName) || !has(toName)) return null;

    const a = this.cityCoords[fromName];
    const b = this.cityCoords[toName];

    const distanceKm = Math.round(this.haversineKm(a, b) * config.roadFactor);
    const tier = this.getTier(weight);

    const extra = tier.id === 'xlarge'
      ? Math.max(0, weight - this.PARCEL_XLARGE_FREE_KG) * this.PARCEL_EXTRA_PER_KG
      : 0;
    const raw = tier.base + distanceKm * tier.perKm + extra;
    const total = this.round2(Math.max(tier.base, this.roundToStep(raw, this.PARCEL_ROUND_STEP)));
    const perKg = this.round2(total / weight);

    return { distanceKm, perKg, total };
  }

  private haversineKm(a: [number, number], b: [number, number]): number {
    const R = 6371;
    const toRad = (d: number) => (d * Math.PI) / 180;
    const dLat = toRad(b[0] - a[0]);
    const dLon = toRad(b[1] - a[1]);
    const h =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  private round2(n: number): number {
    return Math.round(n * 100) / 100;
  }

  private roundToStep(value: number, step: number): number {
    if (!step || step <= 0) return this.round2(value);
    return this.round2(Math.round(value / step) * step);
  }

  // ================== ზომა / წონა / ფასი — მოქმედებები ==================

  selectSize(option: ParcelSizeOption): void {
    // მეორედ დაჭერა არჩევანს აუქმებს (წონა რჩება)
    if (this.selectedSize === option.id) {
      this.selectedSize = null;
      return;
    }

    this.selectedSize = option.id;

    if (!this.weightTouched) {
      this.detailsForm.get('weight')!.setValue(option.avgWeight);
    }
  }

  onWeightInput(): void {
    this.weightTouched = true;
  }

  onPriceInput(): void {
    this.priceTouched = true;
  }

  resetToRecommended(): void {
    this.priceTouched = false;
    this.recalcPrice();
  }

  onNegotiableChange(event: Event): void {
    this.priceNegotiable = (event.target as HTMLInputElement).checked;

    const control = this.detailsForm.get('offeredPrice')!;

    if (this.priceNegotiable) {
      control.disable({ emitEvent: false });
    } else {
      control.enable({ emitEvent: false });
      this.recalcPrice();
    }

    this.cdr.detectChanges();
  }

  // ================== "საიდან" ავტოკომპლიტი ==================

  onFromInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.detailsForm.get('from')!.setValue(value);
    this.filteredFromCities = this.filterCities(value);
    this.showFromDropdown = true;
  }

  onFromFocus(): void {
    const value = this.detailsForm.get('from')!.value || '';
    this.filteredFromCities = this.filterCities(value);
    this.showFromDropdown = true;
    this.showToDropdown = false;
  }

  onFromBlur(): void {
    this.showFromDropdown = false;
    this.detailsForm.get('from')!.markAsTouched();
  }

  selectFromCity(city: string): void {
    const control = this.detailsForm.get('from')!;
    control.setValue(city);
    control.markAsDirty();
    control.markAsTouched();
    this.showFromDropdown = false;
  }

  // ================== "სად" ავტოკომპლიტი ==================

  onToInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.detailsForm.get('to')!.setValue(value);
    this.filteredToCities = this.filterCities(value);
    this.showToDropdown = true;
  }

  onToFocus(): void {
    const value = this.detailsForm.get('to')!.value || '';
    this.filteredToCities = this.filterCities(value);
    this.showToDropdown = true;
    this.showFromDropdown = false;
  }

  onToBlur(): void {
    this.showToDropdown = false;
    this.detailsForm.get('to')!.markAsTouched();
  }

  selectToCity(city: string): void {
    const control = this.detailsForm.get('to')!;
    control.setValue(city);
    control.markAsDirty();
    control.markAsTouched();
    this.showToDropdown = false;
  }

  private filterCities(query: string): string[] {
    const cities = this.GEORGIAN_CITIES || [];
    if (!query || !query.trim()) {
      return cities;
    }
    const normalizedQuery = query.trim().toLowerCase();
    return cities.filter(city => city.toLowerCase().includes(normalizedQuery));
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.elementRef.nativeElement.contains(event.target)) {
      this.showFromDropdown = false;
      this.showToDropdown = false;
    }
  }

  // ============ ფოტოს ატვირთვა + კომპრესია ============

  async onImagesSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = input.files;
    this.imageError = null;

    if (!files || files.length === 0) {
      return;
    }

    const remainingSlots = this.maxImages - this.selectedImages.length;

    if (remainingSlots <= 0) {
      this.imageError = `მაქსიმუმ ${this.maxImages} ფოტოს ატვირთვა შეგიძლიათ`;
      input.value = '';
      return;
    }

    const filesToProcess = Array.from(files).slice(0, remainingSlots);

    if (files.length > remainingSlots) {
      this.imageError = `მაქსიმუმ ${this.maxImages} ფოტოს ატვირთვა შეგიძლიათ`;
    }

    this.isProcessingImages = true;
    this.cdr.detectChanges();

    for (const file of filesToProcess) {
      if (!file.type.startsWith('image/')) {
        this.imageError = 'დასაშვებია მხოლოდ სურათის ფაილები';
        continue;
      }

      if (file.size > this.maxOriginalFileSizeBytes) {
        this.imageError = 'ფოტოს საწყისი ზომა ძალიან დიდია (მაქს. 30MB)';
        continue;
      }

      try {
        const compressedFile = await this.compressImage(file, this.maxFileSizeBytes);
        this.selectedImages.push(compressedFile);

        const previewUrl = await this.readFileAsDataUrl(compressedFile);
        this.imagePreviews.push(previewUrl);
      } catch (err) {
        this.imageError = 'ფოტოს დამუშავება ვერ მოხერხდა';
      }
    }

    this.isProcessingImages = false;
    this.cdr.detectChanges();

    input.value = '';
  }

  removeImage(index: number): void {
    this.selectedImages.splice(index, 1);
    this.imagePreviews.splice(index, 1);
    this.imageError = null;
    this.cdr.detectChanges();
  }

  private async compressImage(file: File, maxSizeBytes: number): Promise<File> {
    if (file.size <= maxSizeBytes) {
      return file;
    }

    const dataUrl = await this.readFileAsDataUrl(file);
    const img = await this.loadImage(dataUrl);

    let width = img.width;
    let height = img.height;
    const maxDimension = 1600;

    if (width > maxDimension || height > maxDimension) {
      if (width > height) {
        height = Math.round((height * maxDimension) / width);
        width = maxDimension;
      } else {
        width = Math.round((width * maxDimension) / height);
        height = maxDimension;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    if (!ctx) {
      throw new Error('Canvas context ვერ შეიქმნა');
    }

    ctx.drawImage(img, 0, 0, width, height);

    let quality = 0.8;
    let blob = await this.canvasToBlob(canvas, quality);

    while (blob.size > maxSizeBytes && quality > 0.1) {
      quality -= 0.1;
      blob = await this.canvasToBlob(canvas, quality);
    }

    if (blob.size > maxSizeBytes) {
      const scaleFactor = Math.sqrt(maxSizeBytes / blob.size);
      canvas.width = Math.max(1, Math.round(width * scaleFactor));
      canvas.height = Math.max(1, Math.round(height * scaleFactor));
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      blob = await this.canvasToBlob(canvas, 0.7);
    }

    return new File(
      [blob],
      file.name.replace(/\.\w+$/, '.jpg'),
      { type: 'image/jpeg' }
    );
  }

  private readFileAsDataUrl(file: File | Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(new Error('ფაილის წაკითხვა ვერ მოხერხდა'));
      reader.readAsDataURL(file);
    });
  }

  private loadImage(dataUrl: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('სურათის ჩატვირთვა ვერ მოხერხდა'));
      img.src = dataUrl;
    });
  }

  private canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('კომპრესია ვერ შესრულდა'))),
        'image/jpeg',
        quality
      );
    });
  }

  // ============ STEP 1: SUBMIT DETAILS ============

  submitDetails(): void {
    if (this.detailsForm.invalid) {
      this.markFormAsTouched();
      this.errorMessage = 'გთხოვთ, შეავსოთ ყველა აუცილებელი ველი';
      return;
    }

    this.errorMessage = null;
    this.successMessage = null;

    const raw = this.detailsForm.getRawValue();
    const weight = Number(raw.weight);

    if (!this.parcelService.isValidRoute(raw.from, raw.to)) {
      this.errorMessage = 'მარშრუტი ვალიდი არ არის';
      return;
    }

    if (!this.parcelService.isValidWeight(weight)) {
      this.errorMessage = 'წონა უნდა იყოს 0.1 - 300 კგ';
      return;
    }

    // ნივთის ღირებულება — არასავალდებულო
    const hasValue = raw.value !== '' && raw.value !== null && raw.value !== undefined;
    if (hasValue && !this.parcelService.isValidValue(Number(raw.value))) {
      this.errorMessage = 'ნივთის ღირებულება უნდა იყოს 1 - 1,000,000 ₾';
      return;
    }

    // გაგზავნის ფასი — სავალდებულო, თუ „შეთანხმებით" არ არის არჩეული.
    // ზედა ლიმიტი არ არის, მინიმუმი კი ზომის საწყისი ფასია
    let offeredPrice: number | null = null;
    let priceMode: PriceMode = 'negotiable';

    if (!this.priceNegotiable) {
      const price = Number(raw.offeredPrice);
      if (raw.offeredPrice === '' || raw.offeredPrice === null || !Number.isFinite(price) || price <= 0) {
        this.errorMessage = 'მიუთითეთ გაგზავნის ფასი ან აირჩიეთ „ფასი შეთანხმებით"';
        return;
      }

      const tier = this.getTier(weight);
      if (this.round2(price) + 0.0001 < tier.base) {
        this.errorMessage = `„${tier.label}“ ზომის გზავნილის მინიმალური ფასი არის ${tier.base} ₾`;
        return;
      }

      offeredPrice = this.round2(price);
      priceMode =
        this.recommendation && Math.abs(offeredPrice - this.recommendation.total) < 0.005
          ? 'auto'
          : 'custom';
    }

    if (!this.parcelService.isValidPhone(raw.senderPhone)) {
      this.errorMessage = 'თქვენი ტელეფონი ვალიდი არ არის';
      return;
    }

    if (!this.parcelService.isValidPhone(raw.recipientPhone)) {
      this.errorMessage = 'მიმღების ტელეფონი ვალიდი არ არის';
      return;
    }

    if (!this.parcelService.isValidShipDate(raw.shipDate)) {
      this.errorMessage = 'თარიღი უნდა იყოს დღეს ან მის შემდეგ';
      return;
    }

    const parcelDetails: SendParcelPayload = {
      from: raw.from,
      to: raw.to,
      shipDate: raw.shipDate,
      description: raw.description,
      weight,
      size: this.selectedSize || undefined,
      value: hasValue ? Number(raw.value) : undefined,
      offeredPrice,
      priceMode,
      recommendedPrice: this.recommendation ? this.recommendation.total : undefined,
      senderPhone: raw.senderPhone,
      recipientPhone: raw.recipientPhone,
      notes: raw.notes || undefined
    };

    this.stepData.parcelDetails = parcelDetails;

    this.currentStep = 'confirmation';
    this.cdr.detectChanges();
  }

  private markFormAsTouched(): void {
    Object.values(this.detailsForm.controls).forEach(control => {
      control.markAsTouched();
    });
  }

  isFieldInvalid(fieldName: string): boolean {
    const field = this.detailsForm.get(fieldName);
    return !!(field && field.invalid && (field.dirty || field.touched));
  }

  // ============ STEP 2: SUBMIT REQUEST ============

  submitRequest(): void {
    if (!this.stepData.parcelDetails) {
      this.errorMessage = 'ინფორმაცია დაკარგულია. გთხოვთ თავიდან დაიწყეთ';
      return;
    }

    this.isSaving = true;
    this.errorMessage = null;
    this.cdr.detectChanges();

    const payload = this.selectedImages.length > 0
      ? this.buildFormData(this.stepData.parcelDetails, this.selectedImages)
      : this.stepData.parcelDetails;

    this.parcelService.createParcelRequest(payload as unknown as ParcelRequest | FormData).subscribe({
      next: (res) => {
        this.isSaving = false;

        if (res.success) {
          this.stepData.requestId = res.requestId || res.data?._id || 'უცნობი';
          this.successMessage = 'განცხადება წარმატებით დაიდო!';
          this.currentStep = 'success';

          this.pixel.track('Lead', { content_name: 'parcel_request' });
        } else {
          this.errorMessage = res.message || 'განცხადება ვერ დამატდა';
        }

        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isSaving = false;
        this.errorMessage = err.error?.message || 'შეცდომა: განცხადება ვერ დამატდა. გთხოვთ, სცადეთ ხელახლა';
        console.error('Error creating parcel request:', err);
        this.cdr.detectChanges();
      }
    });
  }

  // null/undefined ველები FormData-ში არ ემატება (offeredPrice=null → შეთანხმებით)
  private buildFormData(details: SendParcelPayload, images: File[]): FormData {
    const formData = new FormData();

    Object.entries(details).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        formData.append(key, String(value));
      }
    });

    images.forEach((file) => {
      formData.append('images', file, file.name);
    });

    return formData;
  }

  // ============ UTILITIES ============

  goBack(): void {
    if (this.currentStep === 'details') {
      window.history.back();
    } else if (this.currentStep === 'confirmation') {
      this.currentStep = 'details';
      this.errorMessage = null;
    }

    this.cdr.detectChanges();
  }

  finishAndReturn(): void {
    if (this.stepData.parcelDetails && this.stepData.requestId) {
      this.router.navigate(['/profile'], {
        state: {
          newRequest: {
            from: this.stepData.parcelDetails.from,
            to: this.stepData.parcelDetails.to,
            description: this.stepData.parcelDetails.description,
            weight: this.stepData.parcelDetails.weight,
            size: this.stepData.parcelDetails.size,
            value: this.stepData.parcelDetails.value,
            offeredPrice: this.stepData.parcelDetails.offeredPrice,
            priceMode: this.stepData.parcelDetails.priceMode,
            shipDate: this.stepData.parcelDetails.shipDate,
            senderPhone: this.stepData.parcelDetails.senderPhone,
            recipientPhone: this.stepData.parcelDetails.recipientPhone,
            notes: this.stepData.parcelDetails.notes
          },
          requestId: this.stepData.requestId,
          isNewRequest: true
        }
      });
    } else {
      this.router.navigate(['/profile']);
    }
  }

  formatDate(dateString: string): string {
    if (!dateString) return '—';
    return this.parcelService.formatDate(dateString);
  }

  getFormattedPrice(price?: number): string {
    if (!price) return '—';
    return this.parcelService.formatPrice(price);
  }

  getSizeLabel(size?: ParcelSize): string {
    const option = this.sizeOptions.find(o => o.id === size);
    return option ? `${option.icon} ${option.label}` : '';
  }
}
