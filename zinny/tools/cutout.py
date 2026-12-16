"""Funzioni comuni per ritagliare un personaggio dallo sfondo (usate dagli altri strumenti)."""
import numpy as np
from PIL import Image

def is_green(im):
    px = np.array(im.convert("RGB").resize((8, 8)))[[0, 0, -1, -1], [0, -1, 0, -1]].astype(int)
    return all(g - max(r, b) > 60 for r, g, b in px)

def chroma(im):
    """sfondo verde uniforme -> trasparenza (chroma key morbido + despill + leggera erosione)"""
    f = np.array(im.convert("RGB")).astype(np.float32)
    r, g, b = f[..., 0], f[..., 1], f[..., 2]
    a = np.clip(1 - ((g - np.maximum(r, b)) - 30) / 65, 0, 1)
    p = np.pad(a, 1, mode="edge")
    e = np.minimum.reduce([p[i:i + a.shape[0], j:j + a.shape[1]] for i in range(3) for j in range(3)])
    a = np.minimum(a, 0.5 * a + 0.5 * e)
    f[..., 1] = np.minimum(g, np.maximum(r, b))
    return Image.fromarray(np.dstack([f, a * 255]).clip(0, 255).astype(np.uint8), "RGBA")

def ai_cut(im):
    """sfondo qualsiasi -> modello BiRefNet (pip install rembg onnxruntime); toglie anche i mobili"""
    from rembg import remove, new_session
    return remove(im.convert("RGB"), session=new_session("birefnet-general-lite"))

def clean(cut, keep_ratio=0.02):
    """alpha più pulito: scarta il semitrasparente sporco e le piccole isole staccate (resti di mobili)"""
    a = np.array(cut)
    al = a[..., 3].astype(float)
    al = np.where(al < 60, 0, np.clip((al - 60) * 255 / 195, 0, 255))
    try:
        from scipy import ndimage
        lab, n = ndimage.label(al > 20)
        if n > 1:
            sizes = ndimage.sum(np.ones_like(al), lab, range(1, n + 1))
            keep = [i + 1 for i, s in enumerate(sizes) if s >= keep_ratio * sizes.max()]
            al = np.where(np.isin(lab, keep), al, 0)
    except ImportError:
        pass
    a[..., 3] = al.astype(np.uint8)
    return Image.fromarray(a, "RGBA")

def cut_character(path, erase=None):
    """erase = (x0, y0, x1, y1) in frazioni 0-1 del ritaglio: area da cancellare (resti di mobili attaccati)"""
    im = Image.open(path)
    cut = chroma(im) if is_green(im) else ai_cut(im)
    cut = clean(cut)
    cut = cut.crop(cut.getchannel("A").point(lambda v: 255 if v > 20 else 0).getbbox())
    if erase:
        a = np.array(cut)
        h, w = a.shape[:2]
        x0, y0, x1, y1 = erase
        a[int(y0 * h):int(y1 * h), int(x0 * w):int(x1 * w), 3] = 0
        cut = Image.fromarray(a, "RGBA")
    return cut
