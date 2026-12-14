import {useEffect, useRef, useState} from "react";

// Only replay the newest snapshot. A successful server acknowledgement also retires it.
export default function useLocalDraftWrite() {
    const pending = useRef<() => boolean>();
    const [failed, setFailed] = useState(false);
    const clear = () => {
        pending.current = undefined;
        setFailed(false);
    };
    const write = (save: () => boolean) => {
        try {
            if (save() !== false) {
                clear();
                return;
            }
        } catch {
            // Storage can become unavailable while a document is open.
        }
        pending.current = save;
        setFailed(true);
    };
    useEffect(() => {
        if (!failed) return;
        const warn = (event: BeforeUnloadEvent) => {
            if (!pending.current) return;
            event.preventDefault();
            event.returnValue = true;
        };
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [failed]);
    return {write, clear, failed, retry: () => pending.current && write(pending.current)};
}
