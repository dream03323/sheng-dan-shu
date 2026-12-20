import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PhotoPoseEvent } from './photoGestures';

export const NUMBERED_PHOTOS = 4;
export const PHOTO_SHOW_LIMIT = 20;
const BURST_MS = 850;
const VIEW_MS = 1550;
const SHRINK_MS = 500;
const RETURN_MS = 1100;

interface Playback {
  photos: string[];
  step: number;
}

export function usePhotoShow(images: string[], restoreTree: () => void) {
  const latestImages = useRef(images);
  const [selectedIndex, selectIndex] = useState<number | null>(null);
  const [playback, setPlayback] = useState<Playback | null>(null);
  const playing = useRef(false);

  useLayoutEffect(() => {
    latestImages.current = images;
  }, [images]);

  const onPhotoPose = useCallback(({ pose, startsShow }: PhotoPoseEvent) => {
    if (playing.current) return;

    if (startsShow) {
      playing.current = true;
      selectIndex(null);
      setPlayback({ photos: latestImages.current.slice(0, PHOTO_SHOW_LIMIT), step: -1 });
    } else {
      selectIndex(typeof pose === 'number' && pose >= 1 && pose <= NUMBERED_PHOTOS ? pose - 1 : null);
    }
  }, []);

  useEffect(() => {
    if (!playback) return;
    const { step, photos } = playback;
    const end = photos.length * 2;
    const duration = step === -1 ? BURST_MS : step === end ? RETURN_MS : step % 2 === 0 ? VIEW_MS : SHRINK_MS;
    const timer = window.setTimeout(() => {
      if (step === end) {
        restoreTree();
        setPlayback(null);
        playing.current = false;
      } else {
        setPlayback({ photos, step: step + 1 });
      }
    }, duration);
    return () => window.clearTimeout(timer);
  }, [playback, restoreTree]);

  const step = playback?.step ?? -1;
  const returning = playback !== null && step === playback.photos.length * 2;
  const slideIndex = step >= 0 && !returning ? Math.floor(step / 2) : null;
  const activePhoto = playback
    ? slideIndex !== null && step % 2 === 0 ? playback.photos[slideIndex] : null
    : selectedIndex !== null ? images[selectedIndex] : null;
  const status = playback
    ? returning ? '圣诞树正在复原'
      : slideIndex === null ? '星光绽放' : `放映 · 照片 ${slideIndex + 1} / ${playback.photos.length}`
    : activePhoto && selectedIndex !== null ? `照片 ${selectedIndex + 1}` : '';

  return {
    onPhotoPose,
    clearSelection: () => selectIndex(null),
    playing: playback !== null,
    scattered: playback !== null && !returning,
    activePhoto: activePhoto ?? null,
    status,
  };
}
