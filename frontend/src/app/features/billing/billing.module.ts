import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { BillComponent } from './bill/bill.component';
import { BillingGenerateComponent } from './billing-generate/billing-generate.component';

const routes: Routes = [
  { path: '', redirectTo: 'generate', pathMatch: 'full' },
  { path: 'generate', component: BillingGenerateComponent },
  { path: ':id', component: BillComponent },
];

@NgModule({
  declarations: [BillComponent, BillingGenerateComponent],
  imports: [SharedModule, RouterModule.forChild(routes)],
})
export class BillingModule {}
