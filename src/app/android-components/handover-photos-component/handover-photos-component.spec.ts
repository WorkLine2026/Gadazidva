import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HandoverPhotosComponent } from './handover-photos-component';

describe('HandoverPhotosComponent', () => {
  let component: HandoverPhotosComponent;
  let fixture: ComponentFixture<HandoverPhotosComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HandoverPhotosComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(HandoverPhotosComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
