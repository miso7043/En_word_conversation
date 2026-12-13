import { useToast } from '../ui';

export function RepeatControl({ checked, onChange, disabled = false }: {
  checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean;
}) {
  const notify = useToast();
  function change(value: boolean) {
    onChange(value);
    notify(`반복 재생 ${value ? '켬' : '끔'}`);
  }
  return <>
    <label className="icon-button repeat-toggle repeat-mobile" title="반복재생">
      <input type="checkbox" aria-label="반복 재생" disabled={disabled} checked={checked} onChange={event => change(event.target.checked)} />
    </label>
    <button type="button" className="control repeat-desktop border border-edge" aria-pressed={checked}
      disabled={disabled} onClick={() => change(!checked)}>반복재생</button>
  </>;
}
