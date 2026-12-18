import { Icon } from '../ui';
export function MemoryIcon({ active }: {
    active: boolean;
}) { return <span className={active ? 'memory-active' : 'memory-inactive'}><Icon name="brain"/></span>; }
