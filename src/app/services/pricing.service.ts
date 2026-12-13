// 📂 src/app/services/pricing.service.ts
//
// ფასის პრევიუ ფრონტზე. ფორმულა ზუსტად იმეორებს ბექის utils/pricing.js-ს.
// საბოლოო ვალიდაციას ყოველთვის ბექი აკეთებს — ეს სერვისი მხოლოდ მყისიერი პრევიუსთვისაა.
//
// ტარიფებს და ქალაქების კოორდინატებს ერთხელ იტვირთავს (GET /api/parcels/pricing/config)
// და მეხსიერებაში ინახავს, ამიტომ ფორმის შევსებისას დამატებითი მოთხოვნები არ იგზავნება.

import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of, throwError } from 'rxjs';
import { catchError, map, shareReplay, tap } from 'rxjs/operators';
import { environment } from '../environment/environment';

export interface PricingConfig {
  enabled: boolean;
  ratePerKgKm: number;
  roadFactor: number;
  minPricePerKg: number;
  minTotalCharge: number;
  maxMarkupPercent: number;
  roundingStep: number;
}

export type CityCoordinates = Record<string, [number, number]>;

interface PricingData {
  config: PricingConfig;
  coordinates: CityCoordinates;
}

interface PricingConfigResponse {
  success: boolean;
  message?: string;
  config?: PricingConfig;
  coordinates?: CityCoordinates;
}

/**
 * incomplete — ერთ-ერთი ქალაქი ჯერ არ არის მითითებული
 * same       — საიდან და სად ერთი და იგივეა
 * unknown    — ქალაქი სიაში (კოორდინატებში) ვერ მოიძებნა
 * known      — რეკომენდებული ფასი გამოითვალა
 */
export interface RouteInfo {
  status: 'incomplete' | 'same' | 'unknown' | 'known';
  distanceKm?: number;
  recommendedPerKg?: number;
  /** მაქსიმალური დასაშვები ფასი ₾/კგ (ფიქსირებული) */
  maxPerKg?: number | null;
}

@Injectable({
  providedIn: 'root'
})
export class PricingService {
  /** ✅ მაქსიმალური ფასი კგ-ზე (უნდა ემთხვეოდეს ბექის ABSOLUTE_MAX_PRICE_PER_KG-ს) */
  readonly MAX_PRICE_PER_KG = 6;

  private data: PricingData | null = null;
  private load$?: Observable<PricingData>;

  constructor(private http: HttpClient) {}

  get isLoaded(): boolean {
    return this.data !== null;
  }

  get config(): PricingConfig | null {
    return this.data ? this.data.config : null;
  }

  /** true → მოქმედებს უცნობი ქალაქის წესი */
  get isLimitEnabled(): boolean {
    return !!this.data && this.data.config.enabled;
  }

  load(): Observable<PricingData> {
    if (this.data) {
      return of(this.data);
    }

    if (!this.load$) {
      this.load$ = this.http
        .get<PricingConfigResponse>(`${environment.apiUrl}/parcels/pricing/config`, {
          transferCache: false
        })
        .pipe(
          map((res) => {
            if (!res.success || !res.config) {
              throw new Error(res.message || 'ტარიფების ჩატვირთვა ვერ მოხერხდა');
            }
            return { config: res.config, coordinates: res.coordinates || {} } as PricingData;
          }),
          tap((d) => (this.data = d)),
          catchError((err) => {
            this.load$ = undefined; // შემდეგ ჯერზე თავიდან ცდა
            return throwError(() => err);
          }),
          shareReplay(1)
        );
    }

    return this.load$;
  }

  // ---------- დამხმარე ----------

  private round2(n: number): number {
    return Math.round(n * 100) / 100;
  }

  private roundToStep(value: number, step: number): number {
    if (!step || step <= 0) return this.round2(value);
    return this.round2(Math.round(value / step) * step);
  }

  private coords(city: string): [number, number] | null {
    if (!this.data) return null;
    const map = this.data.coordinates;
    // hasOwnProperty — რომ "constructor" ტიპის ტექსტი ქალაქად არ ჩაითვალოს
    return Object.prototype.hasOwnProperty.call(map, city) ? map[city] : null;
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

  // ---------- გამოთვლა ----------

  getRouteInfo(from: string | null | undefined, to: string | null | undefined): RouteInfo {
    const f = (from || '').trim();
    const t = (to || '').trim();

    if (!this.data || !f || !t) return { status: 'incomplete' };
    if (f === t) return { status: 'same' };

    const a = this.coords(f);
    const b = this.coords(t);
    if (!a || !b) return { status: 'unknown' };

    const cfg = this.data.config;
    const distanceKm = Math.round(this.haversineKm(a, b) * cfg.roadFactor);
    const raw = distanceKm * cfg.ratePerKgKm;
    const recommendedPerKg = this.round2(
      Math.min(
        Math.max(this.roundToStep(raw, cfg.roundingStep), cfg.minPricePerKg),
        this.MAX_PRICE_PER_KG
      )
    );
    const maxPerKg = this.MAX_PRICE_PER_KG;

    return { status: 'known', distanceKm, recommendedPerKg, maxPerKg };
  }

  /**
   * სავარაუდო სრული ღირებულება = max(მინიმალური საფასური, წონა × ₾/კგ).
   * null → ფასი "შეთანხმებითაა" ან მონაცემი არასწორია.
   * (გამგზავნის მხარეს ტრიპის ბარათზე/დეტალებში გამოსაყენებლად)
   */
  estimateTotal(weightKg: number | null | undefined, pricePerKg: number | null | undefined): number | null {
    const w = Number(weightKg);
    const p = Number(pricePerKg);
    if (!this.data || !Number.isFinite(w) || w <= 0 || !Number.isFinite(p) || p <= 0) {
      return null;
    }
    return this.round2(Math.max(this.data.config.minTotalCharge, w * p));
  }
}