import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { injectDispatch } from '@ngrx/signals/events';
import { ButtonModule } from '@openng/optimus-ui/button';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { RobotsStore } from '../../data-access/robots-store';
import { robotsPageEvents } from '../../data-access/robots.events';

@Component({
  selector: 'irb-robots-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, RouterLink, ButtonModule, InputTextModule],
  templateUrl: './robots-list.html',
})
export class RobotsList implements OnInit {
  protected readonly store = inject(RobotsStore);
  private readonly dispatch = injectDispatch(robotsPageEvents);

  protected readonly search = signal('');

  ngOnInit(): void {
    this.load();
  }

  protected onSearch(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.search.set(value);
    this.load();
  }

  private load(): void {
    this.dispatch.loadRequested({
      page: 1,
      pageSize: 25,
      search: this.search().trim() || undefined,
      sortBy: 'Name',
      sortDescending: false,
    });
  }
}
