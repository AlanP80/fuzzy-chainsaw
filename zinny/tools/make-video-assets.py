"""Trasforma i video di un personaggio su fondo verde in clip WebM trasparenti e in loop.

Uso:
    python tools/make-video-assets.py --out assets/characters/ID/video \
        riposo=riposo.mp4 parla=parla.mp4 felice=felice.mp4 birichina=birichina.mp4 pisolino=pisolino.mp4

Clip riconosciute dall'app: riposo (obbligatoria), parla, felice, birichina, pisolino.
Quelle che mancano vengono sostituite da "riposo".
Opzione --lie nome1,nome2: clip girate in una seconda posa (default: birichina,pisolino).
I clip della stessa posa condividono lo stesso ritaglio, così passando dall'uno all'altro non "saltano".
Requisiti: ffmpeg (con libvpx-vp9), numpy.
"""
import subprocess, sys, os
import numpy as np

LIE = {"birichina", "pisolino"}   # seconda posa (modificabile con --lie)
FADE = 18          # fotogrammi di dissolvenza per il loop senza stacco
CRF = 36
W, H = 1280, 720
OUT = os.path.join(os.path.dirname(__file__), "..", "assets", "video")

def decode(path, vf=None, size=(W, H)):
    cmd = ["ffmpeg", "-v", "error", "-i", path]
    if vf: cmd += ["-vf", vf]
    cmd += ["-f", "rawvideo", "-pix_fmt", "rgb24", "-"]
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(-1, size[1], size[0], 3)

def key(frames):
    """chroma key morbido sul verde + despill + leggera erosione del bordo"""
    f = frames.astype(np.float32)
    r, g, b = f[..., 0], f[..., 1], f[..., 2]
    d = g - np.maximum(r, b)
    a = np.clip(1 - (d - 30) / 65, 0, 1)
    # erosione 3x3 dell'alpha: elimina l'aloo chiaro sul contorno
    p = np.pad(a, ((0, 0), (1, 1), (1, 1)), mode="edge")
    e = np.minimum.reduce([p[:, i:i + a.shape[1], j:j + a.shape[2]] for i in range(3) for j in range(3)])
    a = np.minimum(a, 0.5 * a + 0.5 * e)
    f[..., 1] = np.minimum(g, np.maximum(r, b))
    return f, a

def main():
    global OUT, LIE
    args = sys.argv[1:]
    for flag in ("--out", "--lie"):
        if flag in args:
            i = args.index(flag); val = args[i + 1]; del args[i:i + 2]
            if flag == "--out": OUT = val
            else: LIE = set(val.split(","))
    clips = dict(x.split("=", 1) for x in args)
    if "riposo" not in clips: sys.exit("Manca la clip obbligatoria: riposo=...")
    os.makedirs(OUT, exist_ok=True)

    # 1) ritaglio comune per gruppo
    boxes = {}
    for name, path in clips.items():
        small = decode(path, "fps=4,scale=320:180", (320, 180))
        _, a = key(small)
        m = (a > 0.3).any(0)
        ys, xs = np.where(m)
        bb = (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)
        g = "lie" if name in LIE else "sit"
        o = boxes.get(g)
        boxes[g] = bb if o is None else (min(o[0], bb[0]), min(o[1], bb[1]), max(o[2], bb[2]), max(o[3], bb[3]))
    crop = {}
    for g, b in boxes.items():
        x0, y0, x1, y1 = [v * 4 for v in b]
        x0, y0 = max(0, x0 - 12), max(0, y0 - 12)
        x1, y1 = min(W, x1 + 12), min(H, y1 + 12)
        x0, y0, x1, y1 = x0 // 2 * 2, y0 // 2 * 2, x1 // 2 * 2, y1 // 2 * 2
        crop[g] = (x0, y0, x1 - x0, y1 - y0)
        print(g, "ritaglio", crop[g])

    # 2) clip: chiave, loop, codifica VP9 con alpha
    for name, path in clips.items():
        g = "lie" if name in LIE else "sit"
        x0, y0, w, h = crop[g]
        frames = decode(path, f"crop={w}:{h}:{x0}:{y0}", (w, h))
        rgb, a = key(frames)
        n = len(rgb); L = n - FADE
        # premoltiplica per fondere senza aloni
        pm = rgb * a[..., None]
        out_pm = pm[:L].copy(); out_a = a[:L].copy()
        for i in range(FADE):
            t = i / FADE                       # 0 -> coda del clip, 1 -> inizio
            out_pm[i] = (1 - t) * pm[L + i] + t * pm[i]
            out_a[i] = (1 - t) * a[L + i] + t * a[i]
        rgb_out = np.where(out_a[..., None] > 1e-3, out_pm / np.maximum(out_a[..., None], 1e-3), 0)
        rgba = np.dstack([np.clip(rgb_out, 0, 255), out_a * 255]) if False else \
               np.concatenate([np.clip(rgb_out, 0, 255), (out_a * 255)[..., None]], axis=-1).astype(np.uint8)
        dst = os.path.join(OUT, name + ".webm")
        enc = subprocess.Popen(
            ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{w}x{h}", "-r", "24",
             "-i", "-", "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-b:v", "0", "-crf", str(CRF),
             "-auto-alt-ref", "0", "-row-mt", "1", "-deadline", "good", "-cpu-used", "3", "-an", dst],
            stdin=subprocess.PIPE)
        enc.communicate(rgba.tobytes())
        print(name, "->", dst, f"{os.path.getsize(dst)/1e6:.1f} MB", f"{L/24:.1f}s")

if __name__ == "__main__":
    main()
