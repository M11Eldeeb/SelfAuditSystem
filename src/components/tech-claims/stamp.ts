// Date stamp burned into every claim photo and video, on the phone, before upload.
// The date is when the photo / video was taken (photo: EXIF date; video: the MP4's own creation time; otherwise the file's
// date), shown in Saudi time with the technician's name.

import { uplinkBytesPerSec } from "./upload";

/** The stamp shows the date only (Saudi calendar day), e.g. 20/10/2026. */
const fmt = (d: Date) => d.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Riyadh" });

// ---------- capture time ----------

/** EXIF DateTimeOriginal of a JPEG (camera local time = Saudi time), or null. */
async function exifDate(file: File): Promise<Date | null> {
  const buf = new DataView(await file.slice(0, 256 * 1024).arrayBuffer());
  if (buf.byteLength < 4 || buf.getUint16(0) !== 0xffd8) return null;
  let p = 2;
  while (p + 4 < buf.byteLength) {
    const marker = buf.getUint16(p);
    const len = buf.getUint16(p + 2);
    if (marker === 0xffe1 && buf.getUint32(p + 4) === 0x45786966) {
      const t = p + 10; // TIFF header
      const le = buf.getUint16(t) === 0x4949;
      const u16 = (o: number) => buf.getUint16(t + o, le);
      const u32 = (o: number) => buf.getUint32(t + o, le);
      const readAscii = (o: number, n: number) => Array.from({ length: n }, (_, i) => String.fromCharCode(buf.getUint8(t + o + i))).join("");
      const findTag = (ifd: number, tag: number): number | null => {
        const n = u16(ifd);
        for (let i = 0; i < n; i++) {
          const e = ifd + 2 + i * 12;
          if (u16(e) === tag) return e;
        }
        return null;
      };
      const ifd0 = u32(4);
      const exifPtr = findTag(ifd0, 0x8769);
      const candidates: number[] = [];
      if (exifPtr != null) {
        const exifIfd = u32(exifPtr + 8);
        const e = findTag(exifIfd, 0x9003) ?? findTag(exifIfd, 0x9004);
        if (e != null) candidates.push(u32(e + 8));
      }
      const e0 = findTag(ifd0, 0x0132);
      if (e0 != null) candidates.push(u32(e0 + 8));
      for (const off of candidates) {
        const m = readAscii(off, 19).match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/);
        if (m) return new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}+03:00`);
      }
      return null;
    }
    if ((marker & 0xff00) !== 0xff00) return null;
    p += 2 + len;
  }
  return null;
}

/** creation_time of an MP4 / MOV (the "mvhd" box inside "moov"), or null. Reads only box headers. */
async function mp4Date(file: File): Promise<Date | null> {
  const read = async (pos: number, n: number) => new DataView(await file.slice(pos, pos + n).arrayBuffer());
  const boxes = async (start: number, end: number, want: string): Promise<{ pos: number; size: number; header: number } | null> => {
    let pos = start;
    for (let guard = 0; pos + 8 <= end && guard < 500; guard++) {
      const h = await read(pos, 16);
      let size = h.getUint32(0);
      const type = String.fromCharCode(h.getUint8(4), h.getUint8(5), h.getUint8(6), h.getUint8(7));
      let header = 8;
      if (size === 1) {
        size = Number(h.getBigUint64(8));
        header = 16;
      } else if (size === 0) size = end - pos;
      if (size < header) return null;
      if (type === want) return { pos, size, header };
      pos += size;
    }
    return null;
  };
  try {
    const moov = await boxes(0, file.size, "moov");
    if (!moov) return null;
    const mvhd = await boxes(moov.pos + moov.header, moov.pos + moov.size, "mvhd");
    if (!mvhd) return null;
    const d = await read(mvhd.pos + mvhd.header, 12);
    const secs = d.getUint8(0) === 1 ? Number(d.getBigUint64(4)) : d.getUint32(4);
    if (!secs) return null;
    const date = new Date((secs - 2082844800) * 1000); // seconds since 1904-01-01 UTC
    return date.getFullYear() > 2015 && date.getTime() < Date.now() + 86_400_000 ? date : null;
  } catch {
    return null;
  }
}

const plausible = (d: unknown): d is Date => d instanceof Date && !Number.isNaN(d.getTime()) && d.getFullYear() >= 2000 && d.getTime() < Date.now() + 86_400_000;

/** Photo: the camera's "taken" date from the file's metadata - JPEG, HEIC (iPhone), PNG, WebP (exifr), else our JPEG reader. */
async function photoTakenAt(file: File): Promise<Date | null> {
  try {
    const exifr = (await import("exifr")).default;
    const tags = (await exifr.parse(file, { pick: ["DateTimeOriginal", "CreateDate", "DateTimeDigitized"] })) as Record<string, unknown> | undefined;
    const d = tags?.DateTimeOriginal ?? tags?.CreateDate ?? tags?.DateTimeDigitized;
    if (plausible(d)) return d;
  } catch {
    // fall through to the built-in reader
  }
  const d = await exifDate(file).catch(() => null);
  return plausible(d) ? d : null;
}

/** Video: the recording date - the phone's own creation-date tag (iPhone MOV, Android MP4), else the MP4 header's. */
async function videoTakenAt(file: File): Promise<Date | null> {
  try {
    const mb = await import("mediabunny");
    const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
    try {
      const d = (await input.getMetadataTags()).date;
      if (plausible(d)) return d;
    } finally {
      input.dispose?.();
    }
  } catch {
    // fall through to the header reader
  }
  const d = await mp4Date(file);
  return plausible(d) ? d : null;
}

/**
 * When the photo / video was taken - from the file itself, so a file picked from the gallery days later still shows the
 * day it was captured. Only when the file carries no date at all is the file's own date used.
 */
async function takenAt(file: File, kind: "photo" | "video"): Promise<Date> {
  const d = kind === "photo" ? await photoTakenAt(file) : await videoTakenAt(file);
  return d ?? new Date(file.lastModified || Date.now());
}

// ---------- drawing ----------

function drawStamp(ctx: CanvasRenderingContext2D, w: number, h: number, lines: string[]) {
  const size = Math.max(14, Math.round(Math.min(w, h) / 26));
  ctx.font = `600 ${size}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  ctx.textBaseline = "top";
  const pad = Math.round(size * 0.45);
  const lineH = Math.round(size * 1.25);
  const boxW = Math.max(...lines.map((l) => ctx.measureText(l).width)) + pad * 2;
  const boxH = lineH * lines.length + pad * 2 - (lineH - size);
  const x = w - boxW - pad;
  const y = h - boxH - pad;
  ctx.fillStyle = "rgba(0,0,0,0.55)";
  ctx.fillRect(x, y, boxW, boxH);
  ctx.fillStyle = "#ffd400";
  lines.forEach((l, i) => ctx.fillText(l, x + pad, y + pad + i * lineH));
}

const baseName = (n: string) => n.replace(/\.[^.]+$/, "");

/**
 * Photo sizes, best first: many pixels and stronger compression keep small numbers readable in far fewer bytes than few
 * pixels and light compression. The first one within the byte limit is sent; the last one is sent whatever its size.
 */
const PHOTO_STEPS = [
  { side: 2560, quality: 0.7 },
  { side: 2560, quality: 0.6 },
  { side: 2048, quality: 0.62 },
];
const PHOTO_BYTES = 450_000;
/** On a phone that sends slowly (under 60 KB a second). */
const PHOTO_BYTES_SLOW = 300_000;
/** A photo already this small is compressed only lightly: it has no detail to spare. */
const SMALL_PHOTO = 1700;

/** True when the photo looks like a copy WhatsApp (or another app) shrank: small, and WhatsApp's name or no camera data in the file. */
export async function isShrunkCopy(file: File): Promise<boolean> {
  try {
    const bitmap = await createImageBitmap(file);
    const longest = Math.max(bitmap.width, bitmap.height);
    bitmap.close();
    if (longest > SMALL_PHOTO) return false;
    if (/-WA\d{3,}|whatsapp/i.test(file.name)) return true;
    const exifr = (await import("exifr")).default;
    const tags = (await exifr.parse(file, { pick: ["Make", "Model", "DateTimeOriginal"] }).catch(() => null)) as Record<string, unknown> | null | undefined;
    return !(tags?.Make || tags?.Model || tags?.DateTimeOriginal);
  } catch {
    return false; // cannot be told: not held up
  }
}

/** A photo with the stamp, as JPEG: up to 2560 px so part numbers and labels can be read, about 400 KB so it is quick to send. */
export async function stampPhoto(file: File, who: string, at?: Date): Promise<File> {
  const when = at ?? (await takenAt(file, "photo"));
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error(`"${file.name}" cannot be opened on this phone - take the photo with the "Take photo" button.`);
  }
  const longest = Math.max(bitmap.width, bitmap.height);
  const speed = uplinkBytesPerSec();
  const limit = speed && speed < 60_000 ? PHOTO_BYTES_SLOW : PHOTO_BYTES;
  const steps = longest <= SMALL_PHOTO ? [{ side: SMALL_PHOTO, quality: 0.85 }] : PHOTO_STEPS;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  let drawn = 0;
  let blob: Blob | null = null;
  for (const step of steps) {
    if (step.side !== drawn) {
      const scale = Math.min(1, step.side / longest);
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      drawStamp(ctx, canvas.width, canvas.height, [fmt(when), who]);
      drawn = step.side;
    }
    blob = (await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", step.quality))) ?? blob;
    if (blob && blob.size <= limit) break;
  }
  bitmap.close();
  if (!blob) throw new Error(`Could not stamp "${file.name}".`);
  return new File([blob], `${baseName(file.name)}_stamped.jpg`, { type: "image/jpeg", lastModified: when.getTime() });
}

function recorderType(): { mime: string; ext: string } | null {
  if (typeof MediaRecorder === "undefined") return null;
  for (const [mime, ext] of [
    ["video/mp4;codecs=avc1.42E01F,mp4a.40.2", "mp4"],
    ["video/mp4", "mp4"],
    ["video/webm;codecs=vp9,opus", "webm"],
    ["video/webm;codecs=vp8,opus", "webm"],
    ["video/webm", "webm"],
  ] as const)
    if (MediaRecorder.isTypeSupported(mime)) return { mime, ext };
  return null;
}

/**
 * A video with the stamp burned in: the video is played (silently) into a canvas that draws the stamp on each frame and
 * recorded again with its sound. Takes as long as the video lasts. The clock in the stamp runs with the video.
 */
/** Video length in seconds (from the file's own header; null if it cannot be read). */
export function videoDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "metadata";
    const done = (d: number | null) => {
      URL.revokeObjectURL(url);
      resolve(d);
    };
    let over = false;
    // Some iPhones (Low Power Mode, a video still in iCloud) never load the video's details: give up after a few
    // seconds instead of waiting forever, and send the video without the length check.
    const timer = setTimeout(() => !over && ((over = true), done(null)), 6000);
    const finish = (d: number | null) => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      done(d);
    };
    v.onloadedmetadata = () => finish(Number.isFinite(v.duration) ? v.duration : null);
    v.onerror = () => finish(null);
    v.muted = true;
    v.playsInline = true;
    v.src = url;
    v.load();
  });
}

/** Thrown by stampVideo when a video stamped at the same time as another could not use the hardware: run it again alone. */
export const FAST_BUSY = "FAST_BUSY";

/** The video length read from the file itself (no video decoder needed) - for a phone whose browser cannot open the video to tell. */
export async function videoLengthFromFile(file: File): Promise<number | null> {
  try {
    const mb = await import("mediabunny");
    const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
    try {
      const d = await input.computeDuration();
      return Number.isFinite(d) && d > 0 ? d : null;
    } finally {
      input.dispose?.();
    }
  } catch {
    return null;
  }
}

const VIDEO_LONG_SIDE = 854; // 480p: still clear enough to see a part, and fewer pixels to draw and encode (the stamping is what takes the time)
const VIDEO_FPS = 24; // 30 / 60 fps phone videos: fewer frames to stamp and send, still smooth

/** Every stamped video is kept to 30 MB or less - quick to send even on a weak connection. */
export const MAX_VIDEO_BYTES = 30 * 1024 * 1024;
const AUDIO_BITRATE = 96_000;

const VIDEO_MAX_BITRATE = 650_000; // 480p / 24 fps evidence video: about 2.8 MB for 30 s (a 90 MB phone video comes out under 5 MB)
const VIDEO_SLOW_FLOOR = 500_000; // never below this just because the connection is weak
const SEND_TARGET_SECONDS = 60; // aim to send a video in about a minute at this phone's own sending speed

/**
 * Video bits per second so `seconds` of video fits in 30 MB (with room for the sound and the file's own overhead), at most
 * 0.9 Mbit/s - and less when this phone has been sending slowly, so the video goes out in about a minute. `squeeze` < 1 when
 * a first try still came out too big.
 */
function videoBitrate(seconds: number | null | undefined, squeeze = 1): number {
  const secs = seconds && Number.isFinite(seconds) && seconds > 0 ? seconds : 120;
  const budget = (MAX_VIDEO_BYTES * 8 * 0.88) / secs - AUDIO_BITRATE;
  let cap = VIDEO_MAX_BITRATE;
  const up = uplinkBytesPerSec();
  if (up) cap = Math.min(cap, Math.max(VIDEO_SLOW_FLOOR, (up * SEND_TARGET_SECONDS * 8 * 0.9) / secs - AUDIO_BITRATE));
  return Math.round(Math.max(200_000, Math.min(cap, budget)) * squeeze);
}

/** Why a fast stamp could not run (kept for the problem report) - one holder per stamp, since several videos can be stamped at once. */
type Problem = { text: string };

/** How the last video was stamped (fast / replay / software / convert) - for the timing report. */
export let lastStampMethod = "";

/** A small copy of the frame: true once any pixel is not (nearly) black. */
function pictureProbe() {
  const probe = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(32, 18) : null;
  const pctx = probe?.getContext("2d", { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D | null | undefined;
  return (src: CanvasImageSource): boolean => {
    if (!pctx) return true;
    pctx.drawImage(src, 0, 0, 32, 18);
    const px = pctx.getImageData(0, 0, 32, 18).data;
    for (let i = 0; i < px.length; i += 4) if (px[i] > 16 || px[i + 1] > 16 || px[i + 2] > 16) return true;
    return false;
  };
}

/**
 * Fast path: the phone's hardware video decoder and encoder (WebCodecs, via Mediabunny) - every frame is drawn with
 * the stamp and re-encoded to 480p H.264, typically several times faster than the video lasts. Null when this phone's
 * browser cannot do it (the caller then uses the slower replay method).
 */
export async function stampVideoFast(file: File, who: string, onProgress: (pct: number) => void, startAt?: Date, squeeze = 1, problem: Problem = { text: "" }): Promise<File | null> {
  problem.text = "";
  if (typeof VideoEncoder === "undefined" || typeof VideoDecoder === "undefined") {
    problem.text = "no WebCodecs";
    return null;
  }
  const mb = await import("mediabunny");
  const start = startAt ?? (await takenAt(file, "video"));
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) {
      problem.text = "no video track";
      return null;
    }
    const seconds = await input.computeDuration().catch(() => null);
    // The sound is copied as it is (an iPhone records AAC, which an MP4 holds as it is). Asking for a new AAC encode instead
    // needs an audio encoder that Safari / iPhone browsers do not have - the sound was then silently left out.
    const audioTrack = await input.getPrimaryAudioTrack().catch(() => null);
    const scale = Math.min(1, VIDEO_LONG_SIDE / Math.max(track.displayWidth, track.displayHeight));
    const outW = Math.round((track.displayWidth * scale) / 2) * 2;
    const outH = Math.round((track.displayHeight * scale) / 2) * 2;
    const canvas = new OffscreenCanvas(outW, outH);
    const ctx = canvas.getContext("2d") as unknown as CanvasRenderingContext2D | null;
    if (!ctx) return null;
    const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target: new mb.BufferTarget() });
    const hasPicture = pictureProbe();
    let sawPicture = false;
    let frames = 0;
    const conversion = await mb.Conversion.init({
      input,
      output,
      tracks: "primary",
      video: {
        width: outW,
        height: outH,
        fit: "contain",
        codec: "avc",
        bitrate: videoBitrate(seconds, squeeze),
        frameRate: VIDEO_FPS,
        forceTranscode: true,
        allowTransformationMetadata: false,
        hardwareAcceleration: "prefer-hardware",
        processedWidth: outW,
        processedHeight: outH,
        process: (sample) => {
          ctx.clearRect(0, 0, outW, outH); // a frame that draws nothing must not keep the previous frame (and its stamp)
          sample.draw(ctx, 0, 0, outW, outH);
          if (!sawPicture && frames++ % 5 === 0) {
            sawPicture = hasPicture(canvas);
            if (!sawPicture && sample.timestamp > 2) throw new Error("black picture");
          }
          drawStamp(ctx, outW, outH, [fmt(new Date(start.getTime() + sample.timestamp * 1000)), who]);
          return canvas;
        },
      },
    });
    if (!conversion.isValid) {
      problem.text = `cannot convert (${conversion.discardedTracks.map((d) => `${d.track.type}: ${d.reason}`).join(", ") || "?"})`;
      return null;
    }
    // A video that has sound must keep it: never hand back a silent copy (the replay method records the sound again).
    if (audioTrack) {
      const lost = conversion.discardedTracks.find((d: { track: { id: number } }) => d.track.id === audioTrack.id);
      if (lost) {
        problem.text = `sound could not be kept (${(lost as { reason?: string }).reason ?? "?"})`;
        return null;
      }
    }
    conversion.onProgress = (p) => onProgress(Math.min(99, Math.round(p * 100)));
    await conversion.execute();
    if (!sawPicture) {
      problem.text = "black picture";
      return null;
    }
    const buffer = output.target.buffer;
    if (!buffer?.byteLength) return null;
    onProgress(100);
    return new File([buffer], `${baseName(file.name)}_stamped.mp4`, { type: "video/mp4", lastModified: start.getTime() });
  } catch (e) {
    console.warn("Fast video stamp unavailable, using the replay method:", e);
    problem.text = e instanceof Error ? e.message : String(e);
    return null;
  } finally {
    input.dispose?.();
  }
}

/**
 * A video with the stamp burned in - the fast hardware path when the phone supports it, else the replay method. When the
 * phone cannot open the video at all (e.g. HEVC / HDR from the gallery), it is first converted to 480p H.264 in
 * software (ffmpeg.wasm) and that copy is stamped, still with the original recording date.
 */
export async function stampVideo(file: File, who: string, onProgress: (pct: number) => void, at?: Date, opts?: { concurrent?: boolean }): Promise<File> {
  const problem: Problem = { text: "" };
  // A result over 30 MB is made again with fewer bits (from the same source - never a stamp on a stamp).
  const fit = async (run: (squeeze: number) => Promise<File | null>): Promise<File | null> => {
    let out = await run(1);
    for (const squeeze of [0.6, 0.35]) {
      if (!out || out.size <= MAX_VIDEO_BYTES) break;
      out = (await run(squeeze).catch(() => null)) ?? out;
    }
    return out;
  };
  const fast = await fit((sq) => stampVideoFast(file, who, onProgress, at, sq, problem).catch(() => null));
  if (fast) {
    lastStampMethod = "fast";
    return fast;
  }
  // Stamped alongside another video and the phone's hardware refused (or gave nothing): the caller runs this one again on its own.
  if (opts?.concurrent && problem.text !== "no WebCodecs") throw new Error(FAST_BUSY);
  const why = [`fast: ${problem.text || "?"}`];
  try {
    let via = "replay";
    const out = (await fit(async (sq) => {
      try {
        return await stampVideoReplay(file, who, onProgress, at, sq);
      } catch (e) {
        if (!(e instanceof Error) || !/black picture/.test(e.message)) throw e;
        // Drawing the video onto a canvas the usual way gives black on this phone (Firefox on Android): hand it to WebGL instead.
        try {
          const g = await stampVideoReplay(file, who, onProgress, at, sq, "gl");
          via = "replay-gl";
          return g;
        } catch (g) {
          throw new Error(`${e.message} / webgl: ${g instanceof Error ? g.message : g}`);
        }
      }
    }))!;
    lastStampMethod = via;
    return out;
  } catch (replayError) {
    why.push(`replay: ${replayError instanceof Error ? replayError.message : replayError}`);
    console.warn("Phone cannot open the video, converting it in software:", replayError);
    // One software pass that converts and stamps (works where the phone has no WebCodecs and its replay is black).
    try {
      const out = await stampVideoSoftware(file, who, onProgress, at);
      lastStampMethod = "software";
      return out;
    } catch (softError) {
      console.warn("Software stamp failed, trying convert + stamp:", softError);
      why.push(`software stamp: ${softError instanceof Error ? softError.message : softError}`);
    }
    const start = at ?? (await takenAt(file, "video"));
    const h264 = await toH264(file, (p) => onProgress(Math.round(p * 0.7))).catch((e) => {
      console.warn("Software conversion failed:", e);
      throw new Error([...why, `convert: ${e instanceof Error ? e.message : e}`].join(" / "));
    });
    const rest = (p: number) => onProgress(70 + Math.round(p * 0.3));
    const out = await fit(
      async (sq) => (await stampVideoFast(h264, who, rest, start, sq, problem).catch(() => null)) ?? (await stampVideoReplay(h264, who, rest, start, sq)),
    ).catch((e) => {
      throw new Error([...why, `fast after convert: ${problem.text || "?"}`, `replay after convert: ${e instanceof Error ? e.message : e}`].join(" / "));
    });
    if (!out) throw new Error(why.join(" / "));
    lastStampMethod = "convert";
    return new File([out], `${baseName(file.name)}_stamped.${out.name.split(".").pop()}`, { type: out.type, lastModified: start.getTime() });
  }
}

// ffmpeg.wasm core 0.12.10 (single-thread, no special page headers needed), served from our own site (public/ffmpeg) -
// the public CDN is slow / unreliable from the branches. Fetched once and cached by the browser.
// The worker is served as-is from public/ffmpeg (copied from @ffmpeg/ffmpeg 0.12.15 dist/esm, renamed .mjs so the proxy
// serves it without a login check): bundled, Turbopack breaks its dynamic import of the core. Re-copy those three files
// when upgrading @ffmpeg/ffmpeg.
const FFMPEG_CORE = "/ffmpeg";

/**
 * Software conversion to H.264 + AAC MP4 - decodes what the phone's own decoder cannot (HEVC, HDR, ...). Slightly lower
 * quality than the normal path (960 px long side) so a phone converts faster and with less memory.
 */
const SOFT_LONG_SIDE = VIDEO_LONG_SIDE;

/** The stamp as a small transparent-backed PNG (drawn by the browser, same look as on photos) that ffmpeg lays over the video. */
async function stampBadge(minSide: number, lines: string[]): Promise<{ png: Uint8Array; pad: number }> {
  const size = Math.max(14, Math.round(minSide / 26));
  const pad = Math.round(size * 0.45);
  const lineH = Math.round(size * 1.25);
  const font = `600 ${size}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas for the stamp");
  ctx.font = font;
  const even = (n: number) => Math.ceil(n / 2) * 2;
  const boxW = even(Math.max(...lines.map((l) => ctx.measureText(l).width)) + pad * 2);
  const boxH = even(lineH * lines.length + pad * 2 - (lineH - size));
  canvas.width = boxW; // resizing resets the drawing state
  canvas.height = boxH;
  ctx.font = font;
  ctx.textBaseline = "top";
  ctx.fillStyle = "rgba(0,0,0,0.55)";
  ctx.fillRect(0, 0, boxW, boxH);
  ctx.fillStyle = "#ffd400";
  lines.forEach((l, i) => ctx.fillText(l, pad, pad + i * lineH));
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
  if (!blob) throw new Error("could not draw the stamp");
  return { png: new Uint8Array(await blob.arrayBuffer()), pad };
}

/** Width, height (as shown, turned the right way up) and length of a video, from its header - no decoder needed. */
export async function videoMeta(file: File): Promise<{ w: number; h: number; seconds: number | null }> {
  try {
    const mb = await import("mediabunny");
    const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
    try {
      const track = await input.getPrimaryVideoTrack();
      if (track && track.displayWidth > 0 && track.displayHeight > 0) {
        return { w: track.displayWidth, h: track.displayHeight, seconds: await input.computeDuration().catch(() => null) };
      }
    } finally {
      input.dispose?.();
    }
  } catch {
    // fall through to the video element
  }
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "metadata";
    let over = false;
    const finish = (r: { w: number; h: number; seconds: number | null }) => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve(r);
    };
    const timer = setTimeout(() => finish({ w: 1280, h: 720, seconds: null }), 6000);
    v.onloadedmetadata = () => finish({ w: v.videoWidth || 1280, h: v.videoHeight || 720, seconds: Number.isFinite(v.duration) ? v.duration : null });
    v.onerror = () => finish({ w: 1280, h: 720, seconds: null });
    v.muted = true;
    v.src = url;
    v.load();
  });
}

/**
 * Last-resort stamp for phones that have neither a hardware video encoder (WebCodecs) nor a working replay (the picture
 * comes out black, e.g. Firefox on Android): ffmpeg.wasm converts the video to 480p H.264 and lays the stamp over it in
 * ONE pass - no phone video decoder or canvas capture is involved. The result is kept under 30 MB.
 */
async function stampVideoSoftware(file: File, who: string, onProgress: (pct: number) => void, at?: Date): Promise<File> {
  const start = at ?? (await takenAt(file, "video"));
  const meta = await videoMeta(file);
  const scale = Math.min(1, SOFT_LONG_SIDE / Math.max(meta.w, meta.h));
  const badge = await stampBadge(Math.min(meta.w, meta.h) * scale, [fmt(start), who]);
  const out = await toH264(file, onProgress, { badge, bitrate: videoBitrate(meta.seconds) });
  return new File([out], `${baseName(file.name)}_stamped.mp4`, { type: "video/mp4", lastModified: start.getTime() });
}

async function toH264(file: File, onProgress: (pct: number) => void, opts?: { badge: { png: Uint8Array; pad: number }; bitrate: number }): Promise<File> {
  const [{ FFmpeg }, { fetchFile, toBlobURL }] = await Promise.all([import("@ffmpeg/ffmpeg"), import("@ffmpeg/util")]);
  const ffmpeg = new FFmpeg();
  const log: string[] = [];
  ffmpeg.on("log", ({ message }) => {
    log.push(message);
    if (log.length > 8) log.shift();
  });
  ffmpeg.on("progress", ({ progress }) => {
    if (progress >= 0 && progress <= 1) onProgress(Math.min(99, Math.round(progress * 100)));
  });
  try {
    const coreURL = await toBlobURL(`${location.origin}${FFMPEG_CORE}/ffmpeg-core.mjs`, "text/javascript");
    const wasmURL = await toBlobURL(`${location.origin}${FFMPEG_CORE}/ffmpeg-core.wasm`, "application/wasm");
    // A worker that fails to start never answers - give up rather than wait forever.
    await Promise.race([
      ffmpeg.load({ classWorkerURL: `${location.origin}/ffmpeg/worker.mjs`, coreURL, wasmURL }),
      new Promise((_, reject) => setTimeout(() => reject(new Error("ffmpeg did not start")), 60_000)),
    ]);
    const ext = (file.name.split(".").pop() || "mp4").toLowerCase().replace(/[^a-z0-9]/g, "") || "mp4";
    const inName = `in.${ext}`;
    await ffmpeg.writeFile(inName, await fetchFile(file));
    const scaleFilter = `scale=w='min(${SOFT_LONG_SIDE},iw)':h='min(${SOFT_LONG_SIDE},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,fps=${VIDEO_FPS}`;
    let code: number;
    if (opts) {
      // Convert and stamp in one pass; the bit-rate cap keeps a long video under the size limit.
      await ffmpeg.writeFile("stamp.png", opts.badge.png);
      const graph = `[0:v]${scaleFilter}[v];[v][1:v]overlay=x=W-w-${opts.badge.pad}:y=H-h-${opts.badge.pad}:format=auto,format=yuv420p[out]`;
      code = await ffmpeg.exec([
        "-i", inName,
        "-i", "stamp.png",
        "-filter_complex", graph,
        "-map", "[out]", "-map", "0:a:0?",
        "-c:v", "libx264", "-preset", "ultrafast", "-crf", "27", "-maxrate", String(opts.bitrate), "-bufsize", String(opts.bitrate * 2), "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "96k",
        "-movflags", "+faststart",
        "out.mp4",
      ]);
    } else {
      code = await ffmpeg.exec([
        "-i", inName,
        "-vf", scaleFilter,
        "-c:v", "libx264", "-preset", "ultrafast", "-crf", "26", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "96k",
        "-movflags", "+faststart",
        "out.mp4",
      ]);
    }
    if (code !== 0) throw new Error(`ffmpeg exit ${code}: ${log.join(" | ")}`);
    const data = await ffmpeg.readFile("out.mp4");
    if (typeof data === "string" || !data.byteLength) throw new Error("ffmpeg produced no video");
    onProgress(100);
    return new File([new Uint8Array(data)], `${baseName(file.name)}.mp4`, { type: "video/mp4" });
  } finally {
    ffmpeg.terminate();
  }
}

/** The stamp box as a small canvas (same look as drawStamp), for the WebGL replay. */
function stampBoxCanvas(minSide: number, lines: string[]): HTMLCanvasElement {
  const size = Math.max(14, Math.round(minSide / 26));
  const pad = Math.round(size * 0.45);
  const lineH = Math.round(size * 1.25);
  const font = `600 ${size}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  const c = document.createElement("canvas");
  const x = c.getContext("2d")!;
  x.font = font;
  const w = Math.ceil(Math.max(...lines.map((l) => x.measureText(l).width)) + pad * 2);
  const h = lineH * lines.length + pad * 2 - (lineH - size);
  c.width = w;
  c.height = h;
  x.font = font;
  x.textBaseline = "top";
  x.fillStyle = "rgba(0,0,0,0.55)";
  x.fillRect(0, 0, w, h);
  x.fillStyle = "#ffd400";
  lines.forEach((l, i) => x.fillText(l, pad, pad + i * lineH));
  return c;
}

/**
 * Draws each video frame with the stamp through WebGL (the frame is a texture): on some phones (Firefox on Android) drawing a playing
 * video onto a 2D canvas gives black, while the GPU path can still see the picture. `seen()` tells whether any frame was not black.
 */
function glRenderer(canvas: HTMLCanvasElement, video: HTMLVideoElement, lines: string[]) {
  const gl = canvas.getContext("webgl", { alpha: false, preserveDrawingBuffer: true, antialias: false });
  if (!gl) throw new Error("no WebGL");
  const shader = (type: number, src: string) => {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(`WebGL shader: ${gl.getShaderInfoLog(sh)}`);
    return sh;
  };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, "attribute vec2 p; varying vec2 v; uniform vec4 r; void main(){ v = vec2(p.x, 1.0 - p.y); gl_Position = vec4(r.xy + p * r.zw, 0.0, 1.0); }"));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, "precision mediump float; varying vec2 v; uniform sampler2D s; void main(){ gl_FragColor = texture2D(s, v); }"));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error("WebGL program did not link");
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const rect = gl.getUniformLocation(prog, "r");
  const texture = () => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return t;
  };
  const videoTex = texture();
  const stampTex = texture();
  const box = stampBoxCanvas(Math.min(canvas.width, canvas.height), lines);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, box);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.viewport(0, 0, canvas.width, canvas.height);
  const pad = Math.round(Math.max(14, Math.round(Math.min(canvas.width, canvas.height) / 26)) * 0.45);
  let saw = false;
  let frames = 0;
  const px = new Uint8Array(4);
  const probe = () => {
    if (saw || frames++ % 5) return;
    // a few spots over the frame, read back from what was just drawn (before the stamp)
    for (const [fx, fy] of [[0.5, 0.5], [0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75], [0.5, 0.25], [0.5, 0.75], [0.15, 0.5], [0.85, 0.5]]) {
      gl.readPixels(Math.floor(canvas.width * fx), Math.floor(canvas.height * fy), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      if (px[0] > 16 || px[1] > 16 || px[2] > 16) return void (saw = true);
    }
  };
  return {
    seen: () => saw,
    draw() {
      gl.disable(gl.BLEND);
      gl.bindTexture(gl.TEXTURE_2D, videoTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
      gl.uniform4f(rect, -1, -1, 2, 2);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      probe();
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindTexture(gl.TEXTURE_2D, stampTex);
      const w = (2 * box.width) / canvas.width;
      const h = (2 * box.height) / canvas.height;
      gl.uniform4f(rect, 1 - w - (2 * pad) / canvas.width, -1 + (2 * pad) / canvas.height, w, h);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
  };
}

async function stampVideoReplay(file: File, who: string, onProgress: (pct: number) => void, startAt?: Date, squeeze = 1, mode: "2d" | "gl" = "2d"): Promise<File> {
  const type = recorderType();
  if (!type) throw new Error("This phone's browser cannot stamp videos - use Chrome or Safari.");
  const start = startAt ?? (await takenAt(file, "video"));
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.src = url;
  video.playsInline = true;
  video.preload = "auto";
  video.muted = false;
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("the video did not open within 20 s (Low Power Mode or iCloud video?)")), 20_000);
      video.onloadedmetadata = () => (clearTimeout(timer), resolve());
      video.onerror = () => (clearTimeout(timer), reject(new Error(`"${file.name}" cannot be played on this phone - record it with the "Record video" button.`)));
      video.load();
    });
    const scale = Math.min(1, VIDEO_LONG_SIDE / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round((video.videoWidth * scale) / 2) * 2;
    canvas.height = Math.round((video.videoHeight * scale) / 2) * 2;
    const ctx = mode === "2d" ? canvas.getContext("2d")! : null;
    const glr = mode === "gl" ? glRenderer(canvas, video, [fmt(start), who]) : null;

    const stream = canvas.captureStream(VIDEO_FPS);
    // Sound: through an audio graph that is not connected to the speaker.
    let audio: AudioContext | null = null;
    try {
      audio = new AudioContext();
      const src = audio.createMediaElementSource(video);
      const dest = audio.createMediaStreamDestination();
      src.connect(dest);
      dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
    } catch {
      video.muted = true; // no sound track rather than no video
    }

    const rec = new MediaRecorder(stream, { mimeType: type.mime, videoBitsPerSecond: videoBitrate(video.duration, squeeze), audioBitsPerSecond: AUDIO_BITRATE });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const stopped = new Promise<void>((r) => (rec.onstop = () => r()));

    // Some phones play a video they cannot decode as a black picture without any error: watch for a real picture
    // (a tiny copy of the frame, before the stamp is drawn) and give up after 2 s of black so the software
    // conversion runs instead.
    const probe = document.createElement("canvas");
    probe.width = 32;
    probe.height = 18;
    const probeCtx = probe.getContext("2d", { willReadFrequently: true });
    let sawPicture = !probeCtx;
    let frames = 0;
    // The video element is drawn straight into the probe: the main canvas still holds the stamp of the frame before (yellow text), which
    // made a phone that draws NO picture (Firefox on Android) look as if it had one - the result was a black video with sound.
    const checkPicture = () => {
      if (sawPicture || !probeCtx || frames++ % 5) return;
      probeCtx.clearRect(0, 0, probe.width, probe.height);
      probeCtx.drawImage(video, 0, 0, probe.width, probe.height);
      const px = probeCtx.getImageData(0, 0, probe.width, probe.height).data;
      for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 0 && (px[i] > 16 || px[i + 1] > 16 || px[i + 2] > 16)) return void (sawPicture = true);
    };
    let noPicture: (() => void) | null = null;
    const draw = () => {
      if (glr) {
        glr.draw();
        if (glr.seen()) sawPicture = true;
      } else if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        checkPicture();
      }
      if (!sawPicture && video.currentTime > 2) noPicture?.();
      if (ctx) drawStamp(ctx, canvas.width, canvas.height, [fmt(new Date(start.getTime() + video.currentTime * 1000)), who]);
      if (video.duration) onProgress(Math.min(99, Math.round((video.currentTime / video.duration) * 100)));
    };
    const vfc = (video as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number }).requestVideoFrameCallback?.bind(video);
    let running = true;
    const loop = () => {
      if (!running) return;
      draw();
      if (vfc) vfc(loop);
      else requestAnimationFrame(loop);
    };

    const ended = new Promise<void>((resolve, reject) => {
      video.onended = () => (sawPicture ? resolve() : reject(new Error("black picture")));
      video.onerror = () => reject(new Error(`Could not stamp "${file.name}".`));
      noPicture = () => reject(new Error("black picture"));
    });
    rec.start(1000);
    await audio?.resume().catch(() => undefined);
    await video.play();
    loop();
    try {
      await ended;
    } catch (e) {
      running = false;
      rec.stop();
      stream.getTracks().forEach((t) => t.stop());
      await audio?.close().catch(() => undefined);
      throw e;
    }
    draw();
    running = false;
    rec.stop();
    await stopped;
    stream.getTracks().forEach((t) => t.stop());
    await audio?.close().catch(() => undefined);
    onProgress(100);
    const blob = new Blob(chunks, { type: type.mime.split(";")[0] });
    if (!blob.size) throw new Error(`Could not stamp "${file.name}".`);
    return new File([blob], `${baseName(file.name)}_stamped.${type.ext}`, { type: type.mime.split(";")[0], lastModified: start.getTime() });
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}
