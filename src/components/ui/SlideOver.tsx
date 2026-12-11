import { useEffect, useId, useRef, type ReactNode, type Ref } from 'react';
import { X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { drawerVariants } from '../../lib/motion';

interface SlideOverProps {
    open: boolean;
    onClose: () => void;
    title: string;
    header?: ReactNode;
    children: ReactNode;
    contentRef?: Ref<HTMLDivElement>;
}

export default function SlideOver({ open, onClose, title, header, children, contentRef }: SlideOverProps) {
    const titleId = useId();
    const closeButton = useRef<HTMLButtonElement>(null);
    const panel = useRef<HTMLElement>(null);
    const reduceMotion = useReducedMotion();

    useEffect(() => {
        if (!open) return;
        const previousFocus = document.activeElement;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        closeButton.current?.focus();
        return () => {
            document.body.style.overflow = previousOverflow;
            if (previousFocus instanceof HTMLElement) previousFocus.focus();
        };
    }, [open]);

    return createPortal(
        <AnimatePresence>
            {open && (
                <div className="fixed inset-0 z-50 overflow-hidden">
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: reduceMotion ? 0 : 0.2 }}
                        className="absolute inset-0 bg-black/25"
                        onClick={onClose}
                        aria-hidden="true"
                    />
                    <motion.aside
                        ref={panel}
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby={titleId}
                        variants={reduceMotion ? undefined : drawerVariants}
                        initial="initial"
                        animate="animate"
                        exit="exit"
                        className="absolute inset-y-0 right-0 flex w-full flex-col border-l border-gray-200 bg-white sm:max-w-md"
                        onKeyDown={event => {
                            if (event.key === 'Escape') {
                                event.stopPropagation();
                                onClose();
                            }
                            if (event.key === 'Tab') {
                                const focusable = panel.current?.querySelectorAll<HTMLElement>(
                                    'button:not([disabled]), a[href], [tabindex="0"]'
                                );
                                if (!focusable?.length) return;
                                const first = focusable[0];
                                const last = focusable[focusable.length - 1];
                                if (event.shiftKey && document.activeElement === first) {
                                    event.preventDefault();
                                    last.focus();
                                } else if (!event.shiftKey && document.activeElement === last) {
                                    event.preventDefault();
                                    first.focus();
                                }
                            }
                        }}
                    >
                        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-gray-200 px-4 py-4 sm:px-6">
                            <div className="min-w-0">
                                <h2 id={titleId} className={header ? 'sr-only' : 'text-lg font-semibold text-gray-900'}>{title}</h2>
                                {header}
                            </div>
                            <button
                                ref={closeButton}
                                type="button"
                                aria-label="Close details"
                                className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                                onClick={onClose}
                            >
                                <X className="h-5 w-5" aria-hidden="true" />
                            </button>
                        </header>
                        <div ref={contentRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 sm:px-6">
                            {children}
                        </div>
                    </motion.aside>
                </div>
            )}
        </AnimatePresence>,
        document.body
    );
}
