import { ComponentFixture, TestBed } from '@angular/core/testing';
import { EditParcelFormComponent } from './edit-parcel-form-component';

describe('EditParcelFormComponent', () => {
  let component: EditParcelFormComponent;
  let fixture: ComponentFixture<EditParcelFormComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [EditParcelFormComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(EditParcelFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
