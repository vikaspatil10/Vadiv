import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { OrderEntryComponent } from './order-entry/order-entry.component';
import { OrderListComponent } from './order-list/order-list.component';

const routes: Routes = [
  { path: '', component: OrderListComponent },
  { path: 'new', component: OrderEntryComponent },
];

@NgModule({
  declarations: [OrderEntryComponent, OrderListComponent],
  imports: [SharedModule, RouterModule.forChild(routes)],
})
export class OrdersModule {}
