import React, { useEffect, useId, useRef } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';

interface SlideOverDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  headerBadge?: React.ReactNode;
  accent?: 'emerald' | 'neutral';
  children: React.ReactNode;
}

/**
 * Progressive-disclosure side drawer (desktop right-side sheet, mobile full-screen sheet).
 * - Closes on Escape key, backdrop click, or browser Back navigation without losing page scroll/filters.
 * - Traps keyboard focus inside the dialog and restores focus to the trigger element on close.
 * - Locks body scroll cleanly while preserving the exact dashboard scroll position.
 */
export function SlideOverDrawer({
  open,
  onClose,
  title,
  subtitle,
  headerBadge,
  accent = 'neutral',
  children,
}: SlideOverDrawerProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const pushedHistoryRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Body scroll lock preserving exact scroll position + Escape / Tab focus trap + Back button support
  useEffect(() => {
    if (!open) return;

    previousFocusRef.current = document.activeElement as HTMLElement | null;

    const scrollY = window.scrollY;
    const prevOverflow = document.body.style.overflow;
    const prevPaddingRight = document.body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;

    document.body.style.overflow = 'hidden';
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }

    // Push a lightweight history state so pressing Back closes the drawer instead of leaving Dashboard
    const drawerStateKey = `finoracle_drawer_${Date.now()}`;
    try {
      window.history.pushState({ ...(window.history.state || {}), __finoracleDrawer: drawerStateKey }, '');
      pushedHistoryRef.current = true;
    } catch {
      pushedHistoryRef.current = false;
    }

    const handlePopState = () => {
      if (pushedHistoryRef.current) {
        pushedHistoryRef.current = false;
        onCloseRef.current();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key === 'Tab' && panelRef.current) {
        const focusables = panelRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('popstate', handlePopState);
    document.addEventListener('keydown', handleKeyDown);

    // Move initial focus cleanly into the drawer
    const focusTimer = window.setTimeout(() => {
      panelRef.current?.focus();
    }, 30);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('popstate', handlePopState);
      document.removeEventListener('keydown', handleKeyDown);

      document.body.style.overflow = prevOverflow;
      document.body.style.paddingRight = prevPaddingRight;
      window.scrollTo(0, scrollY);

      if (pushedHistoryRef.current) {
        pushedHistoryRef.current = false;
        try {
          if (window.history.state?.__finoracleDrawer === drawerStateKey) {
            window.history.back();
          }
        } catch {
          // ignore history errors in test/restricted environments
        }
      }

      if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
        previousFocusRef.current.focus();
      }
    };
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex justify-end overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
        >
          {/* Backdrop */}
          <motion.div
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#0F1E36]/40 backdrop-blur-[3px]"
            aria-hidden="true"
          />

          {/* Drawer Panel (Desktop right-side drawer / Mobile full-screen bottom sheet) */}
          <motion.div
            ref={panelRef}
            tabIndex={-1}
            initial={reduceMotion ? false : { x: '100%' }}
            animate={{ x: 0 }}
            exit={reduceMotion ? undefined : { x: '100%' }}
            transition={{ type: 'spring', damping: 32, stiffness: 340, mass: 0.9 }}
            className="relative z-10 flex h-full w-full flex-col bg-[var(--card)] text-[var(--text-primary)] shadow-2xl outline-none rounded-t-2xl sm:rounded-t-none sm:rounded-l-2xl sm:max-w-[580px] sm:border-l sm:border-[var(--card-border)]"
          >
            {/* Mobile drag handle indicator */}
            <div className="flex justify-center pt-2 sm:hidden" aria-hidden="true">
              <span className="h-1 w-10 rounded-full bg-[var(--card-border)]" />
            </div>
            {/* Sticky Header */}
            <div
              className={`shrink-0 border-b px-5 py-4 sm:px-6 ${
                accent === 'emerald'
                  ? 'border-emerald-800/20 bg-gradient-to-r from-[#0D7A59] via-[#159B72] to-[#0E6A4E] text-white'
                  : 'border-[var(--card-border)] bg-[var(--card)]'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2
                      id={titleId}
                      className={`text-base font-bold tracking-tight sm:text-lg ${
                        accent === 'emerald' ? 'text-white' : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {title}
                    </h2>
                    {headerBadge}
                  </div>
                  {subtitle && (
                    <p
                      className={`mt-0.5 text-xs ${
                        accent === 'emerald' ? 'text-emerald-50/90' : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {subtitle}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={`Close ${title}`}
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 ${
                    accent === 'emerald'
                      ? 'bg-white/15 text-white hover:bg-white/25 focus-visible:ring-white/60'
                      : 'text-[var(--text-muted)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] focus-visible:ring-[var(--primary)]'
                  }`}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto overflow-x-hidden px-5 py-5 sm:px-6">
              {children}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
