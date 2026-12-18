import { Component, OnInit, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-privacy-policy',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './privacy-policy-component.html',
  styleUrl: './privacy-policy-component.scss',
})
export class PrivacyPolicyComponent implements OnInit {
  private title = inject(Title);
  private meta = inject(Meta);

  readonly updatedAt = '18 December 2026';
  readonly contactEmail = 'ggzavna.info@gmail.com'; // <-- ჩაანაცვლე
  readonly developerName = 'Ggzavna Team'; // <-- ჩაანაცვლე

  ngOnInit(): void {
    this.title.setTitle('Privacy Policy | კონფიდენციალურობის პოლიტიკა | ggzavna.ge');
    this.meta.updateTag({
      name: 'description',
      content:
        'Privacy Policy of the Ggzavna app (ggzavna.ge): what data we collect, how we use it and how you can delete it.',
    });
    this.meta.updateTag({ name: 'robots', content: 'index,follow' });
  }
}