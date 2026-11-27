/** Where frames come from: the phone camera, or (for testing without a phone) a canvas. */
export interface FrameSource {
  kind: 'camera' | 'demo';
  element: HTMLVideoElement | HTMLCanvasElement;
  size(): { w: number; h: number };
  stop(): void;
  /** time of the frame being shown (ms); default is the wall clock. The test camera uses virtual time. */
  clock?(): number;
  /** called right before a frame is captured; the test camera advances its virtual time here */
  beforeCapture?(): void;
}

export async function startCamera(video: HTMLVideoElement): Promise<FrameSource> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Caméra indisponible : ouvrez la page en HTTPS (ou sur localhost).');
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
    audio: false,
  });
  // best effort, where the browser allows it: keep the picture sharp while the phone moves
  const track = stream.getVideoTracks()[0];
  try {
    const caps = (track.getCapabilities?.() ?? {}) as Record<string, unknown>;
    const advanced: Record<string, unknown>[] = [];
    if (Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) advanced.push({ focusMode: 'continuous' });
    if (Array.isArray(caps.exposureMode) && caps.exposureMode.includes('continuous')) advanced.push({ exposureMode: 'continuous' });
    if (advanced.length) await track.applyConstraints({ advanced } as MediaTrackConstraints);
  } catch { /* not supported: fine */ }
  video.srcObject = stream;
  video.muted = true;
  video.playsInline = true;
  await video.play();
  return {
    kind: 'camera',
    element: video,
    size: () => ({ w: video.videoWidth, h: video.videoHeight }),
    stop() { for (const t of stream.getTracks()) t.stop(); video.srcObject = null; },
  };
}

/**
 * Freeze focus, exposure and white balance where they are (best effort, where the browser allows it). Called once the mat is found:
 * with continuous autofocus, a hand coming toward the mat makes the camera refocus on the hand (much closer) and re-meter on the skin,
 * so the whole mat goes soft and every code is lost at once. Locked, the mat stays sharp whatever moves above it.
 */
export async function lockCamera(video: HTMLVideoElement): Promise<string[]> {
  const track = (video.srcObject as MediaStream | null)?.getVideoTracks()[0];
  if (!track?.getCapabilities) return [];
  const caps = track.getCapabilities() as Record<string, unknown>;
  const now = (track.getSettings?.() ?? {}) as Record<string, unknown>;
  const locked: string[] = [];
  const tryOne = async (c: Record<string, unknown>, name: string) => { try { await track.applyConstraints({ advanced: [c] } as MediaTrackConstraints); locked.push(name); } catch { /* not supported */ } };
  const manual = (k: string) => Array.isArray(caps[k]) && (caps[k] as string[]).includes('manual');
  if (manual('focusMode')) await tryOne(typeof now.focusDistance === 'number' ? { focusMode: 'manual', focusDistance: now.focusDistance } : { focusMode: 'manual' }, 'focus');
  if (manual('exposureMode')) await tryOne(typeof now.exposureTime === 'number' ? { exposureMode: 'manual', exposureTime: now.exposureTime } : { exposureMode: 'manual' }, 'exposure');
  if (manual('whiteBalanceMode')) await tryOne(typeof now.colorTemperature === 'number' ? { whiteBalanceMode: 'manual', colorTemperature: now.colorTemperature } : { whiteBalanceMode: 'manual' }, 'white balance');
  return locked;
}

/** back to automatic focus and exposure (when the mat is lost for long, or the bench closes) */
export async function unlockCamera(video: HTMLVideoElement) {
  const track = (video.srcObject as MediaStream | null)?.getVideoTracks()[0];
  if (!track?.getCapabilities) return;
  const caps = track.getCapabilities() as Record<string, unknown>;
  const cont = (k: string) => Array.isArray(caps[k]) && (caps[k] as string[]).includes('continuous');
  for (const [k, v] of [['focusMode', 'continuous'], ['exposureMode', 'continuous'], ['whiteBalanceMode', 'continuous']]) if (cont(k)) { try { await track.applyConstraints({ advanced: [{ [k]: v }] } as MediaTrackConstraints); } catch { /* ignore */ } }
}
