import { useEffect, useRef } from 'react';

/**
 * Reset confirmation modal.
 * props:
 *   open, busy, title, subtitle, confirmLabel
 *   cleared: string[]  — what will be reset
 *   kept:    string[]  — what stays untouched
 *   children           — optional note under the lists
 *   onConfirm(), onCancel()
 */
export default function ConfirmDialog({
  open, busy = false, title, subtitle, confirmLabel = 'Reset',
  cleared = [], kept = [], children, onConfirm, onCancel,
}) {
  const ref = useRef(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return undefined;
    if (open) {
      d.classList.remove('closing');
      if (!d.open) d.showModal();
      return undefined;
    }
    if (!d.open) return undefined;
    // Play the shrink-out animation, then actually close.
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) { d.close(); return undefined; }
    d.classList.add('closing');
    const finish = () => { d.classList.remove('closing'); if (d.open) d.close(); };
    const timer = setTimeout(finish, 260); // fallback if animationend doesn't fire
    const onEnd = (e) => { if (e.target === d) { clearTimeout(timer); finish(); } };
    d.addEventListener('animationend', onEnd);
    return () => { clearTimeout(timer); d.removeEventListener('animationend', onEnd); };
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="confirm-dialog"
      aria-labelledby="confirm-title"
      onCancel={(e) => { e.preventDefault(); if (!busy) onCancel(); }}
      onClick={(e) => { if (e.target === e.currentTarget && !busy) onCancel(); }}
    >
      <header className="confirm-head">
        <span className="confirm-icon" aria-hidden="true">↺</span>
        <div>
          <span className="category danger">Reset progress</span>
          <h2 id="confirm-title">{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
      </header>

      <div className="confirm-body">
        <div className="confirm-lists">
          <div className="confirm-list cleared">
            <h3>Will be cleared</h3>
            <ul>{cleared.map((t) => <li key={t}>{t}</li>)}</ul>
          </div>
          <div className="confirm-list kept">
            <h3>Stays as is</h3>
            <ul>{kept.map((t) => <li key={t}>{t}</li>)}</ul>
          </div>
        </div>
        {children && <div className="confirm-note">{children}</div>}
      </div>

      <div className="confirm-actions">
        <button type="button" onClick={onCancel} disabled={busy} autoFocus>Cancel</button>
        <button type="button" className="danger-fill" onClick={onConfirm} disabled={busy}>
          {busy ? 'Resetting…' : confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
