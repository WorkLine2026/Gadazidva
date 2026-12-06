import { Component, Input } from '@angular/core';

/**
 * 🚗💨 გამოსვლის იკონი: ჭიშკარი + მანქანა.
 * - ღილაკზე hover/დაჭერისას მანქანა ჭიშკრიდან გარბის სიჩქარის ხაზებით
 * - [loop]="true" ანიმაციას განუწყვეტლივ აბრუნებს (დიალოგისთვის)
 * ფერი: ჭიშკარი და ბორბლები იღებს მშობლის `color`-ს (currentColor)
 */
@Component({
  selector: 'app-logout-icon',
  standalone: true,
  template: `
    <svg class="lo" [class.lo--loop]="loop"
         [style.width.px]="size" [style.height.px]="size * 0.64"
         viewBox="0 0 56 36" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">

      <!-- ჭიშკარი / გასასვლელი -->
      <path d="M11 4H5a2.5 2.5 0 0 0-2.5 2.5v23A2.5 2.5 0 0 0 5 32h6"
            stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>

      <!-- სიჩქარის ხაზები -->
      <g class="speed" stroke="#ff6a00" stroke-width="2" stroke-linecap="round">
        <path d="M6 17h6"/>
        <path d="M4 22h7"/>
        <path d="M7 27h5"/>
      </g>

      <!-- მანქანა -->
      <g class="car">
        <path d="M16 26v-4a3 3 0 0 1 3-3h2l3.2-5.2a3 3 0 0 1 2.6-1.3h7.4a3 3 0 0 1 2.4 1.2L40 19h2a3 3 0 0 1 3 3v4z"
              fill="#ff6a00"/>
        <path d="M25 19l2.3-3.8h5.4L35.5 19z" fill="#fff" opacity=".92"/>
        <circle cx="45" cy="22" r="1.6" fill="#ffd54a"/>
        <circle cx="23" cy="26.5" r="3.6" fill="currentColor" stroke="#fff" stroke-width="1.5"/>
        <circle cx="38" cy="26.5" r="3.6" fill="currentColor" stroke="#fff" stroke-width="1.5"/>
      </g>
    </svg>
  `,
  styles: [`
    :host { display: inline-flex; align-items: center; line-height: 0; }
    .lo { overflow: visible; }

    .car {
      transition: transform .45s cubic-bezier(.2, .9, .3, 1.2);
      transform-box: fill-box;
    }
    .speed {
      opacity: 0;
      transform: translateX(6px);
      transition: opacity .25s, transform .35s;
    }

    /* ღილაკზე hover / დაჭერა (ტელეფონზეც) */
    :host-context(button:hover) .car,
    :host-context(button:active) .car { transform: translateX(7px); }

    :host-context(button:hover) .speed,
    :host-context(button:active) .speed { opacity: 1; transform: translateX(0); }

    /* უწყვეტი ანიმაცია (დიალოგში) */
    .lo--loop .car   { animation: car-go 2.2s ease-in-out infinite; }
    .lo--loop .speed { animation: speed-go 2.2s ease-in-out infinite; }

    @keyframes car-go {
      0%, 20%  { transform: translateX(0); }
      60%      { transform: translateX(9px); }
      100%     { transform: translateX(0); }
    }
    @keyframes speed-go {
      0%, 20%  { opacity: 0; transform: translateX(6px); }
      55%      { opacity: 1; transform: translateX(0); }
      100%     { opacity: 0; transform: translateX(6px); }
    }

    @media (prefers-reduced-motion: reduce) {
      .car, .speed { transition: none; animation: none !important; }
    }
  `]
})
export class LogoutIconComponent {
  @Input() size = 28;
  @Input() loop = false;
}