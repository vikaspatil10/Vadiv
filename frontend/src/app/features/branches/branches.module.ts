import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { BranchListComponent } from './branch-list/branch-list.component';
import { BranchFormComponent } from './branch-form/branch-form.component';

const routes: Routes = [
  { path: '', component: BranchListComponent },
];

@NgModule({
  declarations: [BranchListComponent, BranchFormComponent],
  imports: [SharedModule, RouterModule.forChild(routes)],
})
export class BranchesModule {}
