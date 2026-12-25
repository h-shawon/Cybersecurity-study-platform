import { useEffect, useRef, useState } from 'react';

// Listens for 'cyber-image' events dispatched by Markdown images and shows a zoom dialog.
export default function ImageViewer() {
  const dialogRef = useRef(null);
  const [src, setSrc] = useState('');

  useEffect(() => {
    const handler = (e) => {
      setSrc(e.detail);
      if (dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal();
    };
    window.addEventListener('cyber-image', handler);
    return () => window.removeEventListener('cyber-image', handler);
  }, []);

  return (
    <dialog ref={dialogRef} className="imgview" onClick={() => dialogRef.current?.close()}>
      <button className="small x" type="button" onClick={() => dialogRef.current?.close()}>Close ✕</button>
      {src && <img src={src} alt="" />}
    </dialog>
  );
}
