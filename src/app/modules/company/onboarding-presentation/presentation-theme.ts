import { ChangeDetectionStrategy, Component, ViewEncapsulation } from '@angular/core';

/**
 * Carries the presentation's palette, keyframes and sonar transition. They are
 * global rules (the palette sits on the host, the org chart camera tour shares a
 * keyframe), but only this lazy route uses them, so they stay out of styles.css.
 */
@Component({
  selector: 'app-presentation-theme',
  template: '',
  styleUrl: './presentation-theme.css',
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PresentationTheme {}
