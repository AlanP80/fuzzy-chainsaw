"""Prepara l'immagine di partenza per un tool image-to-video: personaggio ritagliato su fondo verde 16:9.

Uso:
    python tools/make-green-still.py immagine.webp uscita.png [--erase x0,y0,x1,y1]
--erase cancella un'area (frazioni 0-1 del personaggio ritagliato), utile per i resti di mobili rimasti attaccati.
Il personaggio viene centrato in un riquadro di 1000x930 px su una tela 1920x1080, così tutti i
personaggi hanno più o meno la stessa grandezza sullo schermo.
Requisiti: pillow, numpy, scipy; rembg + onnxruntime se lo sfondo non è già verde.
"""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from PIL import Image
from cutout import cut_character

def main():
    args = sys.argv[1:]
    erase = None
    if '--erase' in args:
        i = args.index('--erase'); erase = tuple(float(v) for v in args[i + 1].split(',')); del args[i:i + 2]
    src, dst = args[:2]
    cut = cut_character(src, erase=erase)
    W, H = 1920, 1080
    s = min(1000 / cut.width, 930 / cut.height)
    c = cut.resize((round(cut.width * s), round(cut.height * s)), Image.LANCZOS)
    bg = Image.new("RGBA", (W, H), (0, 177, 64, 255))
    bg.alpha_composite(c, ((W - c.width) // 2, (H - c.height) // 2))
    os.makedirs(os.path.dirname(os.path.abspath(dst)), exist_ok=True)
    bg.convert("RGB").save(dst, optimize=True)
    print("fatto:", dst, c.size)

if __name__ == "__main__":
    main()
