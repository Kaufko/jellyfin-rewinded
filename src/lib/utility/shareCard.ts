// Renders the Rewind summary as a shareable story-sized PNG (1080x1920) with the
// Canvas 2D API, then hands it to the native share sheet or downloads it.
// No extra dependencies: cover images are the same-origin blob/data URLs that
// loadImage() already put into the summary's <img> elements, so the canvas
// is never tainted.

export type ShareCardData = {
  userName: string;
  year: number | string;
  minutes?: string;
  topTrack?: { name: string; artists: string; image?: HTMLImageElement | null };
  topArtist?: { name: string; image?: HTMLImageElement | null };
  daysListened?: string;
  uniqueTracks?: string;
  uniqueArtists?: string;
  uniqueAlbums?: string;
};

const W = 1080;
const H = 1920;
const ACCENT = "#00A4DC";
const FONT = `Quicksand, system-ui, sans-serif`;

function loadStaticImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function usable(img?: HTMLImageElement | null): img is HTMLImageElement {
  return !!img && img.complete && img.naturalWidth > 0;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Shrinks the font until the text fits, then truncates with an ellipsis. */
function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  weight: number,
  size: number,
  minSize: number,
): string {
  let s = size;
  ctx.font = `${weight} ${s}px ${FONT}`;
  while (ctx.measureText(text).width > maxWidth && s > minSize) {
    s -= 2;
    ctx.font = `${weight} ${s}px ${FONT}`;
  }
  if (ctx.measureText(text).width <= maxWidth) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + "\u2026").width > maxWidth) {
    t = t.slice(0, -1);
  }
  return t.trimEnd() + "\u2026";
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null | undefined,
  x: number,
  y: number,
  size: number,
) {
  ctx.save();
  roundRect(ctx, x, y, size, size, 24);
  ctx.clip();
  if (usable(img)) {
    // center-crop to a square
    const s = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - s) / 2;
    const sy = (img.naturalHeight - s) / 2;
    ctx.drawImage(img, sx, sy, s, s, x, y, size, size);
  } else {
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fillRect(x, y, size, size);
  }
  ctx.restore();
}

function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  roundRect(ctx, x, y, w, h, 28);
  ctx.fillStyle = "rgba(255,255,255,0.05)";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.stroke();
}

export async function renderShareCard(data: ShareCardData): Promise<Blob> {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    try {
      await document.fonts.load(`600 40px Quicksand`);
      await document.fonts.ready;
    } catch {
      // fall back to system fonts
    }
  }

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D is not supported");

  // background
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#0b1a26");
  bg.addColorStop(0.55, "#101010");
  bg.addColorStop(1, "#06283a");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W / 2, 260, 40, W / 2, 260, 700);
  glow.addColorStop(0, "rgba(0,164,220,0.30)");
  glow.addColorStop(1, "rgba(0,164,220,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";

  // header (laid out with a y cursor so the logo's aspect ratio can't overlap)
  let y = 150;
  ctx.fillStyle = "#e5e7eb";
  ctx.fillText(fitText(ctx, `${data.userName}'s`, W - 160, 600, 56, 30), W / 2, y);
  y += 30;

  const logo = await loadStaticImage("/jellyfin/banner-dark.svg");
  if (usable(logo)) {
    const ratio = logo.naturalHeight / logo.naturalWidth;
    let lw = 520;
    let lh = lw * ratio;
    if (lh > 240) {
      lh = 240;
      lw = lh / ratio;
    }
    ctx.drawImage(logo, (W - lw) / 2, y, lw, lh);
    y += lh + 75;
  } else {
    ctx.fillStyle = "#ffffff";
    ctx.font = `700 76px ${FONT}`;
    ctx.fillText("Jellyfin Rewind", W / 2, y + 80);
    y += 170;
  }
  ctx.fillStyle = "#e5e7eb";
  ctx.font = `600 56px ${FONT}`;
  const reportLabel = "Report ";
  const yearLabel = String(data.year);
  const rw = ctx.measureText(reportLabel).width;
  const yw = ctx.measureText(yearLabel).width;
  ctx.textAlign = "left";
  ctx.fillText(reportLabel, (W - rw - yw) / 2, y);
  ctx.fillStyle = ACCENT;
  ctx.fillText(yearLabel, (W - rw - yw) / 2 + rw, y);
  ctx.textAlign = "center";
  y += 55;

  // minutes
  const M = 70;
  const GAP = 30;
  const minH = 250;
  panel(ctx, M, y, W - 2 * M, minH);
  ctx.fillStyle = ACCENT;
  ctx.font = `700 128px ${FONT}`;
  ctx.fillText(data.minutes ?? "0", W / 2, y + 150);
  ctx.fillStyle = "#e5e7eb";
  ctx.font = `500 46px ${FONT}`;
  ctx.fillText("minutes listened", W / 2, y + 215);
  y += minH + GAP;

  // stats row sits at a fixed spot above the footer; the top track/artist
  // panels stretch to fill the space in between
  const sh = 260;
  const sy = H - 140 - sh;
  const colY = y;
  const colH = sy - GAP - colY;
  const colW = (W - 2 * M - GAP) / 2;
  const cover = Math.min(colW - 80, colH - 260);
  const cols: Array<{ label: string; name: string; sub?: string; img?: HTMLImageElement | null }> = [
    {
      label: "Top Track",
      name: data.topTrack?.name ?? "\u2013",
      sub: data.topTrack?.artists,
      img: data.topTrack?.image,
    },
    {
      label: "Top Artist",
      name: data.topArtist?.name ?? "\u2013",
      img: data.topArtist?.image,
    },
  ];
  cols.forEach((c, i) => {
    const x = M + i * (colW + GAP);
    const cx = x + colW / 2;
    panel(ctx, x, colY, colW, colH);
    ctx.fillStyle = "#9ca3af";
    ctx.font = `600 36px ${FONT}`;
    ctx.fillText(c.label.toUpperCase(), cx, colY + 70);
    drawCover(ctx, c.img, cx - cover / 2, colY + 100, cover);
    ctx.fillStyle = ACCENT;
    ctx.fillText(fitText(ctx, c.name, colW - 50, 700, 50, 30), cx, colY + cover + 170);
    if (c.sub) {
      ctx.fillStyle = "#e5e7eb";
      ctx.fillText(fitText(ctx, c.sub, colW - 50, 500, 36, 24), cx, colY + cover + 225);
    }
  });

  // stats
  const stats: Array<[string | undefined, string]> = [];
  if (data.daysListened !== undefined) stats.push([data.daysListened, "days"]);
  stats.push([data.uniqueTracks, "tracks"]);
  stats.push([data.uniqueArtists, "artists"]);
  stats.push([data.uniqueAlbums, "albums"]);
  const sw = (W - 2 * M - GAP * (stats.length - 1)) / stats.length;
  stats.forEach(([value, label], i) => {
    const x = M + i * (sw + GAP);
    panel(ctx, x, sy, sw, sh);
    ctx.fillStyle = ACCENT;
    ctx.fillText(fitText(ctx, value ?? "0", sw - 30, 700, 88, 40), x + sw / 2, sy + 145);
    ctx.fillStyle = "#e5e7eb";
    ctx.font = `500 38px ${FONT}`;
    ctx.fillText(label, x + sw / 2, sy + 205);
  });

  // footer
  ctx.fillStyle = "#6b7280";
  ctx.font = `500 34px ${FONT}`;
  ctx.fillText(`Jellyfin Rewind ${data.year}`, W / 2, H - 80);

  return await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Could not create image"))),
      "image/png",
    )
  );
}

export type ShareResult = "shared" | "downloaded" | "cancelled";

/**
 * Must be called straight from a click handler with an already-rendered file:
 * Safari only allows navigator.share() while the user gesture is still active,
 * so no awaits may come before it.
 */
export async function shareOrDownload(file: File, text: string): Promise<ShareResult> {
  const nav = navigator as Navigator & {
    canShare?: (data: ShareData) => boolean;
  };
  if (typeof nav.share === "function" && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], text });
      return "shared";
    } catch (err) {
      if ((err as DOMException)?.name === "AbortError") return "cancelled";
      console.warn("Native share failed, downloading instead:", err);
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  // the synthetic click must not reach the page's click-to-advance handler
  a.addEventListener("click", (e) => e.stopPropagation());
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return "downloaded";
}

/** Plain-text version of the card, for sharing or pasting into a chat. */
export function buildShareText(data: ShareCardData): string {
  const lines = [`My Jellyfin Rewind ${data.year}`];
  if (data.minutes) lines.push(`${data.minutes} minutes listened`);
  if (data.topTrack) {
    lines.push(
      `Top track: ${data.topTrack.name}` +
        (data.topTrack.artists ? ` by ${data.topTrack.artists}` : ""),
    );
  }
  if (data.topArtist) lines.push(`Top artist: ${data.topArtist.name}`);
  const stats = [
    data.daysListened && `${data.daysListened} days`,
    data.uniqueTracks && `${data.uniqueTracks} tracks`,
    data.uniqueArtists && `${data.uniqueArtists} artists`,
    data.uniqueAlbums && `${data.uniqueAlbums} albums`,
  ].filter(Boolean);
  if (stats.length) lines.push(stats.join(" · "));
  return lines.join("\n");
}

export type TextShareResult = "shared" | "copied" | "cancelled";

/**
 * Shares text through the native share sheet when the browser has one, and
 * otherwise copies it to the clipboard. The copy fallback also works on plain
 * HTTP, where navigator.share and navigator.clipboard do not exist.
 * Call it straight from a click handler, with no awaits before it.
 */
export async function shareOrCopyText(text: string): Promise<TextShareResult> {
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ text });
      return "shared";
    } catch (err) {
      if ((err as DOMException)?.name === "AbortError") return "cancelled";
      console.warn("Native share failed, copying instead:", err);
    }
  }
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return "copied";
    } catch (err) {
      console.warn("Clipboard API failed, trying the fallback:", err);
    }
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  ta.setSelectionRange(0, text.length); // iOS Safari ignores select() alone
  const ok = document.execCommand("copy");
  ta.remove();
  if (!ok) throw new Error("Could not copy the text");
  return "copied";
}
