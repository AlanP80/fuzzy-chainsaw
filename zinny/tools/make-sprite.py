"""Prepara l'immagine di riserva (sprite.png) e il volto per la chat (face.png) di un personaggio.

Uso:
    python tools/make-sprite.py assets/characters/ID immagine.png --name "Nome" [--face x,y,lato]

- Se l'immagine ha lo sfondo verde uniforme lo toglie con un chroma key (consigliato),
  altrimenti usa rembg (pip install rembg onnxruntime).
- --face x,y,lato: ritaglio manuale del volto, in pixel dello sprite finale (altezza 640).
  Senza, il volto viene cercato in cima alla figura.
"""
import json, os, sys
import numpy as np
from PIL import Image

def chroma(im):
    f = np.array(im.convert("RGB")).astype(np.float32)
    r, g, b = f[..., 0], f[..., 1], f[..., 2]
    a = np.clip(1 - ((g - np.maximum(r, b)) - 30) / 65, 0, 1)
    p = np.pad(a, 1, mode="edge")
    e = np.minimum.reduce([p[i:i + a.shape[0], j:j + a.shape[1]] for i in range(3) for j in range(3)])
    a = np.minimum(a, 0.5 * a + 0.5 * e)
    f[..., 1] = np.minimum(g, np.maximum(r, b))
    return Image.fromarray(np.dstack([f, a * 255]).clip(0, 255).astype(np.uint8), "RGBA")

def is_green(im):
    px = np.array(im.convert("RGB").resize((8, 8)))[[0, 0, -1, -1], [0, -1, 0, -1]].astype(int)
    return all(g - max(r, b) > 60 for r, g, b in px)

def main():
    args = sys.argv[1:]
    face_box = name = None
    for flag in ("--face", "--name"):
        if flag in args:
            i = args.index(flag); val = args[i + 1]; del args[i:i + 2]
            if flag == "--face": face_box = [int(x) for x in val.split(",")]
            else: name = val
    out_dir, src = args[0], args[1]
    os.makedirs(out_dir, exist_ok=True)
    im = Image.open(src)
    if is_green(im): cut = chroma(im)
    else:
        from rembg import remove, new_session
        cut = remove(im.convert("RGB"), session=new_session("isnet-anime"))
    cut = cut.crop(cut.getchannel("A").point(lambda v: 255 if v > 20 else 0).getbbox())
    H = 640
    sprite = cut.resize((round(cut.width * H / cut.height), H), Image.LANCZOS)
    sprite.save(os.path.join(out_dir, "sprite.png"), optimize=True)

    if face_box: x, y, s = face_box
    else:
        al = np.array(sprite.getchannel("A")).astype(float)
        top = al[: int(H * 0.14)]
        cx = (top.sum(0) * np.arange(top.shape[1])).sum() / max(top.sum(), 1)
        s = int(H * 0.30); x = int(cx - s / 2); y = 0
    x = max(0, min(x, sprite.width - s)); y = max(0, min(y, H - s))
    sprite.crop((x, y, x + s, y + s)).resize((256, 256), Image.LANCZOS).save(os.path.join(out_dir, "face.png"), optimize=True)

    meta = os.path.join(out_dir, "character.json")
    if name or not os.path.exists(meta):
        json.dump({"name": name or os.path.basename(os.path.abspath(out_dir)).capitalize()}, open(meta, "w"), ensure_ascii=False)
    print("fatto:", out_dir, "- volto:", (x, y, s))

if __name__ == "__main__":
    main()
