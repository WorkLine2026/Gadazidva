import { Component, OnInit, ChangeDetectorRef, HostListener, ElementRef } from '@angular/core';
import { AbstractControl, FormBuilder, FormGroup, Validators, ReactiveFormsModule, ValidationErrors, ValidatorFn } from '@angular/forms';
import { Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { ParcelService, DriverTrip } from '../../services/Parcel.service';
import { SmsVerificationService } from '../../services/smsverifikation.service';
import { Location } from '@angular/common';
import { MetaPixelService } from '../../services/meta-pixel.service';
import { PricingService, RouteInfo } from '../../services/pricing.service';

type PickupStep = 'trip-plan' | 'success';

@Component({
  selector: 'app-pickup-parcel',
  templateUrl: './pickup-parcel-component.html',
  styleUrls: ['./pickup-parcel-component.scss'],
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  providers: [ParcelService]
})
export class PickupParcelComponent implements OnInit {
  currentStep: PickupStep = 'trip-plan';
  tripForm!: FormGroup;
  createdTrip: DriverTrip | null = null;

  isLoading = false;
  errorMessage: string | null = null;
  successMessage: string | null = null;

  // ✅ გამგზავრების დრო — 24-საათიანი ფორმატი: საათები 00–23, წუთები 5 წუთის ბიჯით
  readonly hours: string[] = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
  readonly minutes: string[] = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'));

  // ✅ ავტოკომპლიტისთვის — გახსნილია თუ არა dropdown და გაფილტრული სია თითოეული ველისთვის
  showFromDropdown = false;
  showToDropdown = false;
  filteredFromCities: string[] = [];
  filteredToCities: string[] = [];

  // ✅ მანქანის ფოტოს ატვირთვისთვის
  maxImages = 3;
  maxFileSizeBytes = 1 * 1024 * 1024; // 1MB თითო ფოტოზე (კომპრესიის შემდეგ)
  maxOriginalFileSizeBytes = 30 * 1024 * 1024; // 30MB — ამაზე დიდს არც ვცდით დამუშავებას
  selectedImages: File[] = [];
  imagePreviews: string[] = [];
  imageError: string | null = null;
  isProcessingImages = false; // ✅ compression მიმდინარეობის indicator

  // ============ 💰 ფასის სისტემა ============

  // ბექის ჩვეულებრივი ვალიდაციის ქვედა ზღვარი (enabled-ისგან დამოუკიდებელი)
  readonly MIN_PRICE_PER_KG = 0.1;
  // ცოცხალი გამოთვლის მაგალითები (კგ)
  readonly SAMPLE_WEIGHTS: number[] = [5, 10, 20];

  pricingLoaded = false;
  routeInfo: RouteInfo = { status: 'incomplete' };

  // მძღოლმა თავად მონიშნა „ფასი შეთანხმებით“
  userNegotiable = false;
  // მძღოლმა ხელით შეცვალა ფასი → ავტომატური შევსება აღარ გადაუწერს
  priceManuallyEdited = false;

  readonly GEORGIAN_CITIES_AND_TOWNS = [
    // 1. მსხვილი ქალაქები და რეგიონული ცენტრები
    'თბილისი', 'ბათუმი', 'ქუთაისი', 'რუსთავი', 'გორი',
    'ზუგდიდი', 'ფოთი', 'ხაშური', 'სამტრედია', 'სენაკი',
    'ზესტაფონი', 'თელავი', 'ახალციხე', 'ქობულეთი', 'ოზურგეთი',

    // 2. შიდა ქართლი & ქვემო ქართლი
    'კასპი', 'მარნეული', 'გარდაბანი', 'ბოლნისი', 'დმანისი',
    'წალკა', 'თეთრიწყარო', 'ქარელი', 'სურამი', 'აგარა',
    'მცხეთა', 'თიანეთი', 'ჟინვალი', 'ფასანაური',

    // 3. იმერეთი & რაჭა-ლეჩხუმი-ქვემო სვანეთი
    'ტყიბული', 'წყალტუბო', 'ჭიათურა', 'საჩხერე', 'ხონი',
    'ბაღდათი', 'ვანი', 'თერჯოლა', 'ამბროლაური', 'ონი',
    'ცაგერი', 'ლენტეხი', 'კულაში',

    // 4. სამეგრელო-ზემო სვანეთი
    'ჯვარი', 'აბაშა', 'მარტვილი', 'წალენჯიხა', 'მესტია',
    'ჩხოროწყუ', 'ანაკლია',

    // 5. კახეთი
    'საგარეჯო', 'გურჯაანი', 'ყვარელი', 'სიღნაღი',
    'დედოფლისწყარო', 'ლაგოდეხი', 'ახმეტა',

    // 6. სამცხე-ჯავახეთი
    'ახალქალაქი', 'ნინოწმინდა', 'ბორჯომი', 'ვალე',
    'აბასთუმანი', 'ბაკურიანი', 'ადიგენი', 'ასპინძა',

    // 7. გურია & აჭარა
    'ლანჩხუთი', 'ჩოხატაური', 'ურეკი', 'ქედა',
    'შუახევი', 'ხულო', 'ჩაქვი', 'ხელვაჩაური',

    // 8. მცხეთა-მთიანეთი
    'დუშეთი', 'სტეფანწმინდა',

    // 9. აფხაზეთი & ცხინვალის რეგიონი
    'სოხუმი', 'გაგრა', 'გუდაუთა', 'ოჩამჩირე', 'გალი',
    'ტყვარჩელი', 'ახალი ათონი', 'ცხინვალი', 'ჯავა',
    'ქურთას დასახლება', 'ახალგორი', 'ბიჭვინთა', 'გულრიფში'
  ];

  constructor(
    private fb: FormBuilder,
    private router: Router,
    private parcelService: ParcelService,
    private smsService: SmsVerificationService,
    private cdr: ChangeDetectorRef,
    private elementRef: ElementRef,
    private location: Location,
    private pixel: MetaPixelService,
    private pricing: PricingService
  ) {}

  ngOnInit(): void {
    if (!this.smsService.isAuthenticated()) {
      this.router.navigate(['/login']);
      return;
    }
    this.initTripForm();
    this.loadPricing();
  }

  private initTripForm(): void {
    this.tripForm = this.fb.group({
      from: ['', [Validators.required]],
      to: ['', [Validators.required]],
      departureDate: ['', [Validators.required]],
      // ✅ დრო ორ ველად: საათი და წუთი (24-საათიანი ფორმატი)
      departureHour: ['', [Validators.required]],
      departureMinute: ['', [Validators.required]],
      availableSpace: ['', [Validators.required, Validators.min(1)]],
      // 💰 ფასი: ვალიდატორი ითვალისწინებს „შეთანხმებით“ რეჟიმს (ის ველს თიშავს) და ზედა ზღვარს (6 ₾/კგ)
      pricePerKg: ['', [this.priceValidator]],
      personalNumber: ['', [Validators.required, Validators.minLength(11), Validators.maxLength(11)]],
      senderPhone: ['', [Validators.required]],
      // 🚗 მანქანის მოდელი და ნომერი სავალდებულოა (მხოლოდ ინტერვალებიც არ ჩაითვლება)
      carModel: ['', [Validators.required, Validators.pattern(/\S/)]],
      carPlate: ['', [Validators.required, Validators.pattern(/\S/)]],
      comments: ['']
    });

    // 💰 მარშრუტის ცვლილებისას რეკომენდებული ფასი თავიდან ითვლება
    this.tripForm.get('from')!.valueChanges.subscribe(() => this.recalcPricing());
    this.tripForm.get('to')!.valueChanges.subscribe(() => this.recalcPricing());
  }

  // ================== 💰 ფასის სისტემა ==================

  private loadPricing(): void {
    this.pricing.load().subscribe({
      next: () => {
        this.pricingLoaded = true;
        this.recalcPricing();
      },
      error: () => {
        // ტარიფების გარეშეც ფორმა მუშაობს — საბოლოო შემოწმებას ბექი აკეთებს
        this.pricingLoaded = false;
      }
    });
  }

  // ✅ ფასის ვალიდატორი (property, რომ initTripForm-ში this-ზე წვდომა იყოს)
  private priceValidator: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
    const raw = control.value;

    if (raw === '' || raw === null || raw === undefined) {
      return { required: true };
    }

    const value = Number(raw);
    if (!Number.isFinite(value) || value <= 0) {
      return { invalidPrice: true };
    }

    if (value < this.MIN_PRICE_PER_KG) {
      return { priceMin: true };
    }

    if (value > this.priceMax + 1e-9) {
      return { maxExceeded: true };
    }

    return null;
  };

  /** true → ქალაქი სიაში არ არის და მოქმედებს ზღვარი: მხოლოდ „შეთანხმებით“ */
  get forceNegotiable(): boolean {
    return this.pricingLoaded && this.pricing.isLimitEnabled && this.routeInfo.status === 'unknown';
  }

  get isNegotiable(): boolean {
    return this.userNegotiable || this.forceNegotiable;
  }

  /** ✅ მაქსიმალური დასაშვები ₾/კგ (ფიქსირებული 6, მარშრუტისგან დამოუკიდებელი) */
  get priceMax(): number {
    return this.pricing.MAX_PRICE_PER_KG;
  }

  get recommendedPrice(): number | null {
    return this.routeInfo.status === 'known' ? (this.routeInfo.recommendedPerKg ?? null) : null;
  }

  get pricePlaceholder(): string {
    return this.recommendedPrice !== null ? this.recommendedPrice.toFixed(2) : '0.50';
  }

  get minTotalCharge(): number {
    return this.pricing.config ? this.pricing.config.minTotalCharge : 5;
  }

  /** შეყვანილი ფასი (ვალიდური რიცხვი) ან null */
  get currentPrice(): number | null {
    if (this.isNegotiable) return null;
    const control = this.tripForm?.get('pricePerKg');
    if (!control) return null;
    const v = Number(control.value);
    return control.value !== '' && control.value !== null && Number.isFinite(v) && v > 0 ? v : null;
  }

  get priceDiffersFromRecommended(): boolean {
    return this.recommendedPrice !== null && this.currentPrice !== this.recommendedPrice;
  }

  /** ცოცხალი გამოთვლის მაგალითები: წონა → სავარაუდო ჯამი */
  get sampleTotals(): { weight: number; total: number }[] {
    const price = this.currentPrice;
    if (price === null || !this.pricingLoaded) return [];

    return this.SAMPLE_WEIGHTS
      .map(weight => ({ weight, total: this.pricing.estimateTotal(weight, price) }))
      .filter((s): s is { weight: number; total: number } => s.total !== null);
  }

  private recalcPricing(): void {
    if (!this.pricingLoaded) return;

    const from = this.tripForm.get('from')!.value;
    const to = this.tripForm.get('to')!.value;

    let info = this.pricing.getRouteInfo(from, to);

    // ❗ სანამ მომხმარებელი ჯერ კიდევ წერს/ირჩევს (dropdown ღიაა), ნახევრად დაწერილი
    // ტექსტი „უცნობ ქალაქად“ არ უნდა ჩავთვალოთ
    if (info.status === 'unknown' && (this.showFromDropdown || this.showToDropdown)) {
      info = { status: 'incomplete' };
    }

    this.routeInfo = info;
    this.applyPriceState();
  }

  private applyPriceState(): void {
    const control = this.tripForm.get('pricePerKg')!;

    // „შეთანხმებით“ → ველი გამორთულია და ვალიდაციაში არ მონაწილეობს
    if (this.isNegotiable) {
      if (control.enabled) {
        control.setValue('', { emitEvent: false });
        control.disable({ emitEvent: false });
      }
      this.cdr.detectChanges();
      return;
    }

    if (control.disabled) {
      control.enable({ emitEvent: false });
    }

    const rec = this.recommendedPrice;
    const isEmpty = control.value === '' || control.value === null;

    if (rec !== null) {
      // რეკომენდებული ავტომატურად ივსება, სანამ მძღოლს ხელით არ შეუცვლია
      if (!this.priceManuallyEdited || isEmpty) {
        control.setValue(rec, { emitEvent: false });
        this.priceManuallyEdited = false;
      }
    } else if (!this.priceManuallyEdited) {
      control.setValue('', { emitEvent: false });
    }

    control.updateValueAndValidity({ emitEvent: false });
    this.cdr.detectChanges();
  }

  onPriceInput(): void {
    this.priceManuallyEdited = true;
  }

  onNegotiableChange(event: Event): void {
    this.userNegotiable = (event.target as HTMLInputElement).checked;
    if (!this.userNegotiable) {
      this.priceManuallyEdited = false;
    }
    this.applyPriceState();
  }

  useRecommendedPrice(): void {
    const rec = this.recommendedPrice;
    if (rec === null || this.isNegotiable) return;

    const control = this.tripForm.get('pricePerKg')!;
    control.setValue(rec);
    control.markAsDirty();
    this.priceManuallyEdited = false;
    this.cdr.detectChanges();
  }

  priceErrorMessage(): string {
    const errors = this.tripForm.get('pricePerKg')?.errors;
    if (!errors) return '';

    if (errors['required']) {
      return 'მიუთითეთ ფასი ან აირჩიეთ „ფასი შეთანხმებით“';
    }
    if (errors['priceMin']) {
      return `ფასი უნდა იყოს მინიმუმ ${this.MIN_PRICE_PER_KG} ₾/კგ`;
    }
    if (errors['maxExceeded']) {
      return `ფასი ვერ იქნება ${this.priceMax.toFixed(2)} ₾/კგ-ზე მეტი`;
    }
    return 'ფასი არასწორია';
  }

  // ================== "საიდან" ავტოკომპლიტი ==================

  onFromInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    // dropdown ჯერ იხსნება, მერე იცვლება მნიშვნელობა — რომ ფასის გადათვლამ ნახევრად დაწერილი ტექსტი „უცნობად“ არ ჩათვალოს
    this.showFromDropdown = true;
    this.tripForm.get('from')!.setValue(value);
    this.filteredFromCities = this.filterCities(value);
  }

  onFromFocus(): void {
    const value = this.tripForm.get('from')!.value || '';
    this.filteredFromCities = this.filterCities(value);
    this.showFromDropdown = true;
    // ✅ მეორე სია არ უნდა დარჩეს ღია
    this.showToDropdown = false;
  }

  // ✅ ფოკუსის დაკარგვისას სია იხურება. არჩევა mousedown-ზე ხდება (preventDefault-ით),
  // ამიტომ blur ქალაქზე დაჭერისას საერთოდ არ გამოიძახება
  onFromBlur(): void {
    this.showFromDropdown = false;
    this.tripForm.get('from')!.markAsTouched();
    this.recalcPricing();
  }

  selectFromCity(city: string): void {
    const control = this.tripForm.get('from')!;
    this.showFromDropdown = false;
    control.setValue(city);
    control.markAsDirty();
    control.markAsTouched();
  }

  // ================== "სად" ავტოკომპლიტი ==================

  onToInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.showToDropdown = true;
    this.tripForm.get('to')!.setValue(value);
    this.filteredToCities = this.filterCities(value);
  }

  onToFocus(): void {
    const value = this.tripForm.get('to')!.value || '';
    this.filteredToCities = this.filterCities(value);
    this.showToDropdown = true;
    this.showFromDropdown = false;
  }

  onToBlur(): void {
    this.showToDropdown = false;
    this.tripForm.get('to')!.markAsTouched();
    this.recalcPricing();
  }

  selectToCity(city: string): void {
    const control = this.tripForm.get('to')!;
    this.showToDropdown = false;
    control.setValue(city);
    control.markAsDirty();
    control.markAsTouched();
  }

  // ✅ ფილტრავს ქალაქების სიას შეყვანილი ტექსტის მიხედვით (case-insensitive)
  private filterCities(query: string): string[] {
    if (!query || !query.trim()) {
      return this.GEORGIAN_CITIES_AND_TOWNS;
    }
    const normalizedQuery = query.trim().toLowerCase();
    return this.GEORGIAN_CITIES_AND_TOWNS.filter(city =>
      city.toLowerCase().includes(normalizedQuery)
    );
  }

  // ✅ დავხუროთ dropdown-ები, თუ მომხმარებელმა გარეთ დააჭირა
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.elementRef.nativeElement.contains(event.target)) {
      const wasOpen = this.showFromDropdown || this.showToDropdown;
      this.showFromDropdown = false;
      this.showToDropdown = false;
      if (wasOpen) {
        this.recalcPricing();
      }
    }
  }

  // ============ მანქანის ფოტოს ატვირთვა + კომპრესია ============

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
      // ✅ ტიპის შემოწმება
      if (!file.type.startsWith('image/')) {
        this.imageError = 'დასაშვებია მხოლოდ სურათის ფაილები';
        continue;
      }

      // ✅ ძალიან დიდ ფაილებს არც ვცდილობთ დამუშავებას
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

    // ✅ input-ის გასუფთავება, რომ იმავე ფაილის ხელახლა არჩევა შესაძლებელი იყოს
    input.value = '';
  }

  removeImage(index: number): void {
    this.selectedImages.splice(index, 1);
    this.imagePreviews.splice(index, 1);
    this.imageError = null;
    this.cdr.detectChanges();
  }

  // ✅ სურათს ამცირებს resize + quality-ის ეტაპობრივი შემცირებით, სანამ maxSizeBytes-ს არ ჩაეტევა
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

    // ✅ თუ quality-ის დაწევითაც ვერ ჩავეტიეთ ზომაში — დამატებით ვამცირებთ განზომილებას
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

  // ============ ფორმის გაგზავნა ============

  submitTrip(): void {
    if (this.tripForm.invalid) {
      this.markFormAsTouched();
      this.errorMessage = 'გთხოვთ, შეავსოთ ყველა აუცილებელი ველი';
      return;
    }

    this.isLoading = true;
    this.errorMessage = null;
    this.cdr.detectChanges();

    // 💰 „შეთანხმებით“ → pricePerKg არ იგზავნება (ბექზე ინახება null-ად).
    // ფიქსირებულ ფასს ბექი მაინც დამოუკიდებლად გადაამოწმებს.
    const pricePerKg = this.isNegotiable
      ? undefined
      : Number(this.tripForm.get('pricePerKg')!.value);

    const departureHour = String(this.tripForm.get('departureHour')!.value).padStart(2, '0');
    const departureMinute = String(this.tripForm.get('departureMinute')!.value).padStart(2, '0');

    const tripData: DriverTrip = {
      from: String(this.tripForm.get('from')!.value).trim(),
      to: String(this.tripForm.get('to')!.value).trim(),
      departureDate: this.combineDateAndTime(
        this.tripForm.get('departureDate')!.value,
        departureHour,
        departureMinute
      ),
      departureTime: `${departureHour}:${departureMinute}`,
      availableSpace: Number(this.tripForm.get('availableSpace')!.value),
      pricePerKg: pricePerKg,
      personalNumber: this.tripForm.get('personalNumber')!.value,
      senderPhone: this.tripForm.get('senderPhone')!.value,
      // 🚗 სავალდებულო ველები: ვასუფთავებთ ზედმეტ ინტერვალებს, ნომერი — დიდი ასოებით
      carModel: String(this.tripForm.get('carModel')!.value).trim(),
      carPlate: String(this.tripForm.get('carPlate')!.value).trim().toUpperCase(),
      comments: this.tripForm.get('comments')!.value || undefined,
      _id: '',
      driverId: ''
    };

    // ✅ თუ მანქანის ფოტოები ატვირთულია, ვაგზავნით FormData-ს, თუ არა — ჩვეულებრივ JSON-ს
    const payload = this.selectedImages.length > 0
      ? this.buildFormData(tripData, this.selectedImages)
      : tripData;

    this.parcelService.createTrip(payload).subscribe({
      next: (res) => {
        this.isLoading = false;

        if (res.success) {
          this.createdTrip = tripData;
          this.currentStep = 'success';
          this.successMessage = 'მგზავრობის განცხადება წარმატებით დაემატა! 🎉';

          // ✅ ყველა listener-ს აცნობით (პროფილის კომპონენტი მოუსმენს)
          this.parcelService.notifyTripCreated(tripData);
          this.pixel.trackCustom('TripCreated');
        } else {
          this.errorMessage = res.message || 'მგზავრობა ვერ განათავსდა';
        }

        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isLoading = false;
        this.errorMessage = err.error?.message || 'შეცდომა: მგზავრობა ვერ განათავსდა';
        this.cdr.detectChanges();
      }
    });
  }

  // ✅ ქმნის FormData-ს ტექსტური ველებით + ფოტოებით ('images' ველის სახელით)
  private buildFormData(trip: DriverTrip, images: File[]): FormData {
    const formData = new FormData();

    Object.entries(trip).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        formData.append(key, String(value));
      }
    });

    images.forEach((file) => {
      formData.append('images', file, file.name);
    });

    return formData;
  }

  // ✅ თარიღი + საათი + წუთი => "YYYY-MM-DDTHH:mm"
  private combineDateAndTime(date: string, hour: string, minute: string): string {
    return new Date(`${date}T${hour}:${minute}:00+04:00`).toISOString();
  }

  private markFormAsTouched(): void {
    Object.values(this.tripForm.controls).forEach(control => control.markAsTouched());
  }

  isFieldInvalid(fieldName: string): boolean {
    const field = this.tripForm.get(fieldName);
    return !!(field && field.invalid && (field.dirty || field.touched));
  }

  formatDateTime(dateString?: string | null): string {
    if (!dateString) return '—';
    const date = new Date(dateString);
    return date.toLocaleDateString('ka-GE') + ' ' + date.toLocaleTimeString('ka-GE', { hour: '2-digit', minute: '2-digit', hour12: false });
  }

  goBack(): void {
    if (this.currentStep === 'trip-plan') {
      this.location.back();
    } else if (this.currentStep === 'success') {
      this.currentStep = 'trip-plan';
    }

    this.cdr.detectChanges();
  }

  returnToProfile(): void {
    this.router.navigate(['/profile']);
  }
}

