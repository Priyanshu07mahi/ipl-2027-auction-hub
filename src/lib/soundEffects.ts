/**
 * Exclusive /trumpet_ipl.mp3 broadcast audio player.
 * No synthesized Web Audio API sounds or fallback chimes/buzzers are used.
 */

let sharedTrumpetAudio: HTMLAudioElement | null = null;

/**
 * Plays ONLY /trumpet_ipl.mp3 via a shared HTMLAudioElement, restarting cleanly
 * from 0 on rapid triggers.
 */
export function playIplTrumpetCue(options?: {
  onPlay?: () => void;
  onEnded?: () => void;
}): void {
  if (typeof window === "undefined") return;

  try {
    if (!sharedTrumpetAudio) {
      sharedTrumpetAudio = new Audio("/trumpet_ipl.mp3");
      sharedTrumpetAudio.preload = "auto";
    }

    sharedTrumpetAudio.onended = () => {
      options?.onEnded?.();
    };
    sharedTrumpetAudio.onerror = () => {
      options?.onEnded?.();
    };

    sharedTrumpetAudio.pause();
    sharedTrumpetAudio.currentTime = 0;

    options?.onPlay?.();
    const playPromise = sharedTrumpetAudio.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch(() => {
        options?.onEnded?.();
      });
    }
  } catch {
    options?.onEnded?.();
  }
}
