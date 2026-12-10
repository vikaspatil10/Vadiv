import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { KdsComponent } from './kds.component';

const routes: Routes = [{ path: '', component: KdsComponent }];

@NgModule({
  declarations: [KdsComponent],
  imports: [SharedModule, RouterModule.forChild(routes)],
})
export class KdsModule {}
