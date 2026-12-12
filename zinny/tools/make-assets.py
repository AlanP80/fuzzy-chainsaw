"""Ritaglia le illustrazioni di Zinny dallo sfondo e prepara gli asset.

Uso (opzionale, gli asset pronti sono già in assets/):
    pip install rembg onnxruntime pillow numpy
    python tools/make-assets.py img_seduta.webp img_sdraiata.webp img_busto.webp
"""
import sys
import numpy as np
from PIL import Image
from rembg import remove, new_session

sit_p, rest_p, bust_p = sys.argv[1:4]
sess = new_session("isnet-anime")

def cut(path):
    o = remove(Image.open(path).convert("RGB"), session=sess)
    a = np.array(o)
    al = a[..., 3].astype(float)
    # pulizia bordi: scarta il semitrasparente "sporco" lasciato dal modello
    al = np.where(al < 60, 0, np.clip((al - 60) * 255 / 195, 0, 255))
    a[..., 3] = al.astype(np.uint8)
    return Image.fromarray(a)

def trim_resize(im, height):
    im = im.crop(im.getbbox())
    return im.resize((round(im.width * height / im.height), height), Image.LANCZOS)

sit = cut(sit_p)
# la gamba finisce nell'acqua: dissolvenza morbida sul fondo
a = np.array(sit); h = a.shape[0]
ys = np.where(a[..., 3].max(axis=1) > 0)[0]
bottom = ys.max(); fade = 90
for i in range(fade):
    y = bottom - fade + i
    a[y, :, 3] = (a[y, :, 3] * (1 - i / fade)).astype(np.uint8)
trim_resize(Image.fromarray(a), 640).save("assets/zinny-sit.png", optimize=True)
trim_resize(cut(rest_p), 420).save("assets/zinny-rest.png", optimize=True)

bust = cut(bust_p)
bust.crop((90, 0, 700, 610)).resize((256, 256), Image.LANCZOS).save("assets/zinny-face.png", optimize=True)
print("fatto")
