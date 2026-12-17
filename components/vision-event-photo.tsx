"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import styles from "./vision-events.module.css";

function DownloadIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/></svg>;
}

export function VisionEventPhoto({ id, title }: { id: string; title: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const url = `/api/vision/events/${encodeURIComponent(id)}/photo`;
  const downloadUrl = `${url}?download=1`;
  const previewLabel = `Увеличить фото: ${title}`;
  const downloadLabel = `Скачать фото: ${title}`;

  function show() {
    dialog.current?.showModal();
    setPreviewError(false);
    setOpen(true);
  }

  return (
    <div className={styles.photo}>
      {unavailable ? <small className={styles.photoNotice}>Фото недоступно</small> : <>
        <button className={styles.thumbnail} type="button" aria-label={previewLabel} title={previewLabel} onClick={show}>
          <Image unoptimized src={url} alt="" width={128} height={80} loading="lazy" onError={() => setUnavailable(true)} />
        </button>
        <a className={styles.download} href={downloadUrl} download aria-label={downloadLabel}><DownloadIcon />Скачать</a>
      </>}
      <dialog
        ref={dialog}
        className={styles.lightbox}
        aria-labelledby={`vision-photo-${id}`}
        onClose={() => setOpen(false)}
        onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close(); }}
      >
        <div className={styles.preview}>
          <header>
            <strong id={`vision-photo-${id}`}>{title}</strong>
            <button className={styles.iconButton} type="button" autoFocus aria-label="Закрыть фото" title="Закрыть фото" onClick={() => dialog.current?.close()}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
            </button>
          </header>
          {open && (previewError
            ? <p className={styles.photoNotice} role="status">Не удалось открыть фото.</p>
            : <Image unoptimized className={styles.fullPhoto} src={url} alt={`Кадр события: ${title}`} width={960} height={540} loading="eager" onError={() => setPreviewError(true)} />)}
          <footer><a className={styles.download} href={downloadUrl} download aria-label={downloadLabel}><DownloadIcon />Скачать</a></footer>
        </div>
      </dialog>
    </div>
  );
}
