export type IconName = 'dashboard' | 'dashboardActive' | 'tasks' | 'tasksActive' | 'projects' | 'projectsActive' | 'blockers' | 'history' | 'settings' | 'bell' | 'warning' | 'info' | 'calendar' | 'arrow';

// Original Figma exports; intrinsic SVG dimensions are intentionally preserved.
export function Icon({ name }: { name: IconName }) {
  return <span className="icon" aria-hidden="true"><img src={`/assets/figma/${name}.svg`} alt="" /></span>;
}
