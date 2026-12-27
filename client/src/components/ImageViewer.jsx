import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const FADE_MS = 240; // a little longer than the fade-out in app.css

// Listens for 'cyber-image' events dispatched by Markdown images and shows the
// picture in a dialog. Click the picture to zoom in and out; click outside it
// (or press Esc) to close.
export default function ImageViewer() {
  const dialogRef = useRef(null);
  const boxRef = useRef(null);
  const imgRef = useRef(null);
  const timer = useRef(0);
  const [src, setSrc] = useState('');
  const [closing, setClosing] = useState(false);
  const [zoom, setZoom] = useState(null); // null, or the width and the spot clicked

  useEffect(() => {
    const handler = (e) => {
      clearTimeout(timer.current);
      setClosing(false);
      setZoom(null);
      setSrc(e.detail);
      if (dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal();
    };
    window.addEventListener('cyber-image', handler);
    return () => {
      window.removeEventListener('cyber-image', handler);
      clearTimeout(timer.current);
    };
  }, []);

  const finish = () => {
    clearTimeout(timer.current);
    dialogRef.current?.close();
    setSrc('');
    setZoom(null);
    setClosing(false);
  };

  const close = () => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return finish();
    setClosing(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(finish, FADE_MS);
  };

  const toggleZoom = (e) => {
    if (zoom) return setZoom(null);
    const img = imgRef.current;
    const r = img.getBoundingClientRect();
    // Full size; a picture already shown at (about) full size is doubled.
    const width = img.naturalWidth > r.width * 1.15 ? img.naturalWidth : r.width * 2;
    const mouse = e.detail > 0; // a keyboard "click" has no position
    const x = mouse ? e.clientX : r.left + r.width / 2;
    const y = mouse ? e.clientY : r.top + r.height / 2;
    setZoom({ width, x, y, fx: (x - r.left) / r.width, fy: (y - r.top) / r.height });
  };

  // Focus the picture, so Enter zooms it.
  useEffect(() => {
    if (src) imgRef.current?.parentElement.focus({ preventScroll: true });
  }, [src]);

  // Keep the spot that was clicked under the pointer.
  useLayoutEffect(() => {
    if (!zoom) return;
    const box = boxRef.current;
    const b = box.getBoundingClientRect();
    box.scrollLeft = zoom.fx * imgRef.current.offsetWidth - (zoom.x - b.left);
    box.scrollTop = zoom.fy * imgRef.current.offsetHeight - (zoom.y - b.top);
  }, [zoom]);

  return (
    <dialog
      ref={dialogRef}
      className={`imgview${closing ? ' closing' : ''}`}
      aria-label="Picture"
      onClick={(e) => e.target === dialogRef.current && close()}
      onCancel={(e) => { e.preventDefault(); close(); }}
      onClose={() => { if (!dialogRef.current?.open && src) finish(); }}
    >
      {src && (
        <div ref={boxRef} className="pic-box">
          <button
            type="button"
            className={`pic${zoom ? ' zoomed' : ''}`}
            aria-label={zoom ? 'Zoom out' : 'Zoom in'}
            onClick={toggleZoom}
          >
            <img ref={imgRef} src={src} alt="" style={zoom ? { width: zoom.width } : undefined} />
          </button>
        </div>
      )}
    </dialog>
  );
}
