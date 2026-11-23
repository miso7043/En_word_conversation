import { Icon, useToast } from '../ui';
import type { Settings } from '../study';

export function ThemeControls({ settings, changeSettings }: { settings: Settings; changeSettings: (settings: Settings) => void }) {
  const notify = useToast();
  return <>
    <div className="theme-buttons ml-auto flex gap-1 md:hidden" role="group" aria-label="테마">
      {([['dark', '어둡게', 'moon'], ['light', '밝게', 'sun'], ['system', '시스템', 'system']] as const).map(([value, label, icon]) => <button key={value} className={`theme-button border ${settings.theme === value ? 'border-accent bg-sky-950 text-accent' : 'border-edge'}`} aria-label={label} title={label} aria-pressed={settings.theme === value} onClick={() => { changeSettings({ ...settings, theme: value }); notify(`${label} 테마`); }}><Icon name={icon} /></button>)}
    </div>
    <label className="ml-auto hidden text-sm md:block"><span className="sr-only">테마</span><select aria-label="테마" value={settings.theme} onChange={event => { changeSettings({ ...settings, theme: event.target.value }); notify(`${({ dark: '어둡게', light: '밝게', system: '시스템' } as Record<string, string>)[event.target.value]} 테마`); }}><option value="dark">어둡게</option><option value="light">밝게</option><option value="system">시스템</option></select></label>
  </>;
}
