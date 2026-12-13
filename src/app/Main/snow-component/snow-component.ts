
import {
  AfterViewInit,
  Component,
  ElementRef,
  Inject,
  NgZone,
  OnDestroy,
  PLATFORM_ID,
  ViewChild
} from '@angular/core';

import { isPlatformBrowser } from '@angular/common';

type SnowType = 'soft' | 'crystal' | 'sparkle';

interface Flake {
  x: number;
  y: number;
  size: number;
  speed: number;
  drift: number;
  phase: number;
  alpha: number;
  type: SnowType;
  rotation: number;
  rotationSpeed: number;
  twinkle: number;
  twinkleSpeed: number;
}

@Component({
  selector: 'app-snow',
  templateUrl: './snow-component.html',
  styleUrl: './snow-component.scss'
})
export class SnowComponent implements AfterViewInit, OnDestroy {

  @ViewChild('canvas', { static: true })
  canvasRef!: ElementRef<HTMLCanvasElement>;

  private ctx!: CanvasRenderingContext2D;

  private flakes: Flake[] = [];

  private softSprite!: HTMLCanvasElement;
  private crystalSprite!: HTMLCanvasElement;
  private sparkleSprite!: HTMLCanvasElement;

  private width = 0;
  private height = 0;

  private rafId = 0;
  private lastTime = 0;

  private dpr = 1;

  private readonly isBrowser: boolean;

  private motionQuery?: MediaQueryList;

  constructor(
    private zone: NgZone,
    @Inject(PLATFORM_ID) platformId: Object
  ) {
    this.isBrowser = isPlatformBrowser(platformId);
  }

  // ─────────────────────────────────────
  // INITIALIZATION
  // ─────────────────────────────────────

  ngAfterViewInit(): void {

    if (!this.isBrowser) return;

    this.motionQuery = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    );

    if (this.motionQuery.matches) return;

    const context =
      this.canvasRef.nativeElement.getContext('2d', {
        alpha: true
      });

    if (!context) return;

    this.ctx = context;

    // ყველა სპრაიტი მხოლოდ ერთხელ იხატება
    this.softSprite = this.createSoftSprite();
    this.crystalSprite = this.createCrystalSprite();
    this.sparkleSprite = this.createSparkleSprite();

    this.resize();

    this.zone.runOutsideAngular(() => {

      window.addEventListener('resize', this.onResize, {
        passive: true
      });

      document.addEventListener(
        'visibilitychange',
        this.onVisibilityChange
      );

      if (!document.hidden) {
        this.start();
      }
    });
  }

  ngOnDestroy(): void {

    if (!this.isBrowser) return;

    this.stop();

    window.removeEventListener('resize', this.onResize);

    document.removeEventListener(
      'visibilitychange',
      this.onVisibilityChange
    );
  }

  // ─────────────────────────────────────
  // EVENTS
  // ─────────────────────────────────────

  private onResize = (): void => {
    this.resize();
  };

  private onVisibilityChange = (): void => {

    if (document.hidden) {
      this.stop();
    } else {
      this.start();
    }
  };

  // ─────────────────────────────────────
  // SOFT SNOW SPRITE
  // ─────────────────────────────────────

  private createSoftSprite(): HTMLCanvasElement {

    const size = 96;

    const canvas = document.createElement('canvas');

    canvas.width = size;
    canvas.height = size;

    const ctx = canvas.getContext('2d')!;

    const center = size / 2;

    const gradient = ctx.createRadialGradient(
      center, center, 0,
      center, center, center
    );

    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.15, 'rgba(255,255,255,0.98)');
    gradient.addColorStop(0.35, 'rgba(245,250,255,0.9)');
    gradient.addColorStop(0.55, 'rgba(190,220,255,0.48)');
    gradient.addColorStop(0.8, 'rgba(120,175,255,0.14)');
    gradient.addColorStop(1, 'rgba(120,175,255,0)');

    ctx.fillStyle = gradient;

    ctx.fillRect(0, 0, size, size);

    return canvas;
  }

  // ─────────────────────────────────────
  // BEAUTIFUL CRYSTAL SPRITE
  // ─────────────────────────────────────

  private createCrystalSprite(): HTMLCanvasElement {

    const size = 160;

    const canvas = document.createElement('canvas');

    canvas.width = size;
    canvas.height = size;

    const ctx = canvas.getContext('2d')!;

    const center = size / 2;
    const length = 61;

    // გარე ცისფერი ნათება
    ctx.save();

    ctx.shadowColor = 'rgba(130,190,255,0.9)';
    ctx.shadowBlur = 16;

    ctx.strokeStyle = 'rgba(155,205,255,0.75)';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';

    this.drawCrystalArms(ctx, center, length);

    ctx.restore();

    // ძირითადი თეთრი კრისტალი
    ctx.strokeStyle = 'rgba(255,255,255,0.98)';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';

    this.drawCrystalArms(ctx, center, length);

    // კრისტალის შუაგული
    const centerGlow = ctx.createRadialGradient(
      center, center, 0,
      center, center, 12
    );

    centerGlow.addColorStop(0, '#ffffff');
    centerGlow.addColorStop(0.4, '#e8f5ff');
    centerGlow.addColorStop(1, 'rgba(160,210,255,0)');

    ctx.fillStyle = centerGlow;

    ctx.beginPath();
    ctx.arc(center, center, 12, 0, Math.PI * 2);
    ctx.fill();

    return canvas;
  }

  private drawCrystalArms(
    ctx: CanvasRenderingContext2D,
    center: number,
    length: number
  ): void {

    for (let i = 0; i < 6; i++) {

      ctx.save();

      ctx.translate(center, center);
      ctx.rotate((Math.PI / 3) * i);

      ctx.beginPath();

      ctx.moveTo(0, 0);
      ctx.lineTo(length, 0);

      // პირველი განშტოებები
      for (const position of [0.38, 0.58, 0.78]) {

        const x = length * position;

        const branchLength = position === 0.78 ? 12 : 16;

        for (const direction of [-1, 1]) {

          ctx.moveTo(x, 0);

          ctx.lineTo(
            x + branchLength * Math.cos(Math.PI / 3),
            direction * branchLength * Math.sin(Math.PI / 3)
          );
        }
      }

      // პატარა ბოლო კრისტალი
      ctx.moveTo(length - 10, -7);
      ctx.lineTo(length, 0);
      ctx.lineTo(length - 10, 7);

      ctx.stroke();

      ctx.restore();
    }
  }

  // ─────────────────────────────────────
  // MAGICAL SPARKLES
  // ─────────────────────────────────────

  private createSparkleSprite(): HTMLCanvasElement {

    const size = 64;

    const canvas = document.createElement('canvas');

    canvas.width = size;
    canvas.height = size;

    const ctx = canvas.getContext('2d')!;

    const center = size / 2;

    const glow = ctx.createRadialGradient(
      center, center, 0,
      center, center, 30
    );

    glow.addColorStop(0, 'rgba(255,255,255,1)');
    glow.addColorStop(0.15, 'rgba(255,255,255,0.9)');
    glow.addColorStop(0.4, 'rgba(195,225,255,0.35)');
    glow.addColorStop(1, 'rgba(150,200,255,0)');

    ctx.fillStyle = glow;

    ctx.fillRect(0, 0, size, size);

    // ოთხქიმიანი მბზინავი ვარსკვლავი
    ctx.save();

    ctx.translate(center, center);

    ctx.fillStyle = 'rgba(255,255,255,0.95)';

    ctx.beginPath();

    ctx.moveTo(0, -23);
    ctx.quadraticCurveTo(3, -3, 23, 0);
    ctx.quadraticCurveTo(3, 3, 0, 23);
    ctx.quadraticCurveTo(-3, 3, -23, 0);
    ctx.quadraticCurveTo(-3, -3, 0, -23);

    ctx.fill();

    ctx.restore();

    return canvas;
  }

  // ─────────────────────────────────────
  // RESIZE
  // ─────────────────────────────────────

  private resize(): void {

    const canvas = this.canvasRef.nativeElement;

    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.width = window.innerWidth;
    this.height = window.innerHeight;

    canvas.width = Math.round(this.width * this.dpr);
    canvas.height = Math.round(this.height * this.dpr);

    this.ctx.setTransform(
      this.dpr, 0,
      0, this.dpr,
      0, 0
    );

    // ეკრანის ზომის მიხედვით ფიფქების რაოდენობა
    const total = Math.round(
      Math.min(
        Math.max(this.width / 9, 65),
        165
      )
    );

    this.flakes = Array.from(
      { length: total },
      () => this.createFlake(true)
    );
  }

  // ─────────────────────────────────────
  // CREATE SNOWFLAKE
  // ─────────────────────────────────────

  private createFlake(randomY: boolean): Flake {

    const random = Math.random();

    let type: SnowType;

    if (random < 0.12) {
      type = 'crystal';
    } else if (random < 0.24) {
      type = 'sparkle';
    } else {
      type = 'soft';
    }

    let size: number;

    switch (type) {

      case 'crystal':
        size = Math.random() * 6 + 9;
        break;

      case 'sparkle':
        size = Math.random() * 3 + 3;
        break;

      default:
        size = Math.random() * 6 + 3.5;
    }

    return {

      x: Math.random() * this.width,

      y: randomY
        ? Math.random() * this.height
        : -30 - Math.random() * 50,

      size,

      // დიდი ფიფქები უფრო სწრაფია
      speed: size * 0.075 + 0.3,

      // ქარის განსხვავებული სიძლიერე
      drift: Math.random() * 0.65 + 0.15,

      phase: Math.random() * Math.PI * 2,

      alpha: type === 'crystal'
        ? Math.random() * 0.25 + 0.7
        : Math.random() * 0.4 + 0.5,

      type,

      rotation: Math.random() * Math.PI * 2,

      rotationSpeed:
        (Math.random() - 0.5) * 0.025,

      twinkle: Math.random() * Math.PI * 2,

      twinkleSpeed: Math.random() * 0.035 + 0.01
    };
  }

  // ─────────────────────────────────────
  // ANIMATION CONTROL
  // ─────────────────────────────────────

  private start(): void {

    if (this.rafId) return;

    this.lastTime = performance.now();

    this.rafId = requestAnimationFrame(this.loop);
  }

  private stop(): void {

    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  // ─────────────────────────────────────
  // MAIN ANIMATION
  // ─────────────────────────────────────

  private loop = (time: number): void => {

    const delta = Math.min(
      (time - this.lastTime) / 16.67,
      2.5
    );

    this.lastTime = time;

    const ctx = this.ctx;

    ctx.clearRect(
      0,
      0,
      this.width,
      this.height
    );

    for (const flake of this.flakes) {

      // ბუნებრივი ვერტიკალური მოძრაობა
      flake.y += flake.speed * delta;

      // ნაზი ქარი მარჯვნივ და მარცხნივ
      const wind =
        Math.sin(time * 0.00065 + flake.phase) *
        flake.drift;

      const gentleWind =
        Math.sin(time * 0.0002) * 0.15;

      flake.x += (
        wind + gentleWind + 0.08
      ) * delta;

      // ბრუნვა
      flake.rotation += flake.rotationSpeed * delta;

      // ციმციმი
      flake.twinkle += flake.twinkleSpeed * delta;

      const shimmer =
        0.78 + Math.sin(flake.twinkle) * 0.22;

      // ეკრანის ქვემოთ გასული ფიფქის დაბრუნება
      if (flake.y > this.height + 35) {
        Object.assign(
          flake,
          this.createFlake(false)
        );
      }

      // ეკრანის გვერდებზე დაბრუნება
      if (flake.x > this.width + 35) {
        flake.x = -35;
      }

      if (flake.x < -35) {
        flake.x = this.width + 35;
      }

      ctx.globalAlpha = flake.alpha * shimmer;

      const sprite =
        flake.type === 'crystal'
          ? this.crystalSprite
          : flake.type === 'sparkle'
            ? this.sparkleSprite
            : this.softSprite;

      const scale =
        flake.type === 'crystal' ? 1.15 : 1;

      const drawSize = flake.size * scale * 2;

      if (flake.type !== 'soft') {

        ctx.save();

        ctx.translate(flake.x, flake.y);

        ctx.rotate(flake.rotation);

        ctx.drawImage(
          sprite,
          -drawSize / 2,
          -drawSize / 2,
          drawSize,
          drawSize
        );

        ctx.restore();

      } else {

        ctx.drawImage(
          sprite,
          flake.x - drawSize / 2,
          flake.y - drawSize / 2,
          drawSize,
          drawSize
        );
      }
    }

    ctx.globalAlpha = 1;

    this.rafId = requestAnimationFrame(this.loop);
  };

}
