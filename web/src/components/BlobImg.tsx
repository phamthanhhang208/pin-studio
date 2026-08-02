import { useEffect, useMemo } from 'react';

interface BlobImgProps {
  blob: Blob;
  alt: string;
  className?: string;
}

/** <img> từ Blob trong IndexedDB — tự quản lý object URL, tự thu hồi. */
export default function BlobImg({ blob, alt, className }: BlobImgProps) {
  const url = useMemo(() => URL.createObjectURL(blob), [blob]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return <img src={url} alt={alt} className={className} />;
}
