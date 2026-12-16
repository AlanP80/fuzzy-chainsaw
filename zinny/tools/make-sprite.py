"""Prepara l'immagine di riserva (sprite.png) e il volto per la chat (face.png) di un personaggio.

Uso:
    python tools/make-sprite.py assets/characters/ID immagine.png --name "Nome" [--face x,y,lato] [--erase x0,y0,x1,y1]

- Se l'immagine ha lo sfondo verde uniforme lo toglie con un chroma key (consigliato),
  altrimenti usa il modello BiRefNet (pip install rembg onnxruntime scipy), che toglie anche i mobili.
- --face x,y,lato: ritaglio manuale del volto, in pixel dello sprite finale (altezza 640).
  Senza, il volto viene cercato in cima alla figura.
"""
import json, os, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
from cutout import cut_character

def main():
    args = sys.argv[1:]
    face_box = name = None
    erase = None
    for flag in ("--face", "--name", "--erase"):
        if flag in args:
            i = args.index(flag); val = args[i + 1]; del args[i:i + 2]
            if flag == "--face": face_box = [int(x) for x in val.split(",")]
            elif flag == "--erase": erase = tuple(float(v) for v in val.split(","))
            else: name = val
    out_dir, src = args[0], args[1]
    os.makedirs(out_dir, exist_ok=True)
    cut = cut_character(src, erase=erase)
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
