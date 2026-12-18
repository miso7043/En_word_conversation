import { useEffect, useRef, useState } from 'react';
import type { LearningRecords } from './useLearningRecords';
export function useIdleCounts(learning: LearningRecords | undefined) {
    const active = useRef(false);
    const [items, setItems] = useState(learning?.items ?? []);
    useEffect(() => {
        if (!active.current && learning?.ready)
            setItems(learning.items);
    }, [learning?.items, learning?.ready]);
    return { items, active, sync: (state: string) => {
            active.current = state !== 'stopped';
            if (!active.current && learning?.ready)
                setItems(learning.items);
        } };
}
