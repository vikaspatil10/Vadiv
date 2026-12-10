import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { TableListComponent } from './table-list/table-list.component';
import { TableFormComponent } from './table-form/table-form.component';

const routes: Routes = [{ path: '', component: TableListComponent }];

@NgModule({
  declarations: [TableListComponent, TableFormComponent],
  imports: [SharedModule, RouterModule.forChild(routes)],
})
export class TablesModule {}
