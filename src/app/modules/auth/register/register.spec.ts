import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { Register } from './register';

@Component({ selector: 'app-login-stub', template: '' })
class LoginStub {}

describe('Register', () => {
  let component: Register;
  let fixture: ComponentFixture<Register>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Register],
      providers: [provideRouter([{ path: 'auth/login', component: LoginStub }])],
    })
    .compileComponents();

    fixture = TestBed.createComponent(Register);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('sends visitors to the sign-in page', () => {
    expect(component).toBeTruthy();
    expect(TestBed.inject(Router).url).toBe('/auth/login');
  });
});
