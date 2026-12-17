import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ParcelExpiryDialog } from './parcel-expiry-dialog';

describe('ParcelExpiryDialog', () => {
  let component: ParcelExpiryDialog;
  let fixture: ComponentFixture<ParcelExpiryDialog>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ParcelExpiryDialog],
    }).compileComponents();

    fixture = TestBed.createComponent(ParcelExpiryDialog);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
