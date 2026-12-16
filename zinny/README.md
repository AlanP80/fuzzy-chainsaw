# Zinny 🌿

Assistente animata che vive nell'angolo in basso a destra del desktop del Mac: al clic si apre una chat e risponde tramite l'API di Claude, con animazioni video vere.

## Installare come app (senza Terminale)

Ogni volta che il codice cambia, GitHub costruisce da solo l'app per Mac (scheda **Actions** → *Zinny per Mac* → file `Zinny-mac`, dentro ci sono i due `.dmg`):

- `Zinny-AppleSilicon.dmg` per i Mac con chip M1/M2/M3/M4
- `Zinny-Intel.dmg` per i Mac Intel

Apri il `.dmg`, trascina Zinny in **Applicazioni**. Al primo avvio macOS la blocca perché non è firmata a pagamento: vai in **Impostazioni di Sistema → Privacy e sicurezza → Apri comunque**. Dal menu nella barra in alto puoi attivare **Avvia all'accensione del Mac**.

## Avvio da Terminale (per provare)

Serve Node.js (`node -v`). Dal Terminale, dentro questa cartella:

```bash
npm install
npm start
```

La prima volta clicca su Zinny e incolla la tua chiave API Anthropic (`sk-ant-…`, la crei su console.anthropic.com). Viene cifrata con il Portachiavi di macOS e non finisce mai nel codice.

## Uso

| Azione | Cosa succede |
|---|---|
| Clic su Zinny | apre la chat |
| Trascina Zinny | la sposti dove vuoi sullo schermo, ricorda dove l'hai messa (la chat si sposta sopra, sotto o di lato) |
| `⌥⌘Z` | apre la chat da qualsiasi app |
| `Esc` | chiude la chat |
| Icona nella barra dei menu | voce on/off, personalità, cambio chiave, cancella memoria, esci |

## Animazioni

| Situazione | Clip (`assets/characters/<id>/video/`) |
|---|---|
| Ferma | `riposo` |
| Pensa e parla | `parla` |
| Ha finito di rispondere | dipende dall'umore scelto da Claude: `felice` se ride, `birichina` (occhiolino da sdraiata) se scherza, niente se è neutra |
| 45 s senza interazioni | si sdraia (`birichina`) e poi dorme (`pisolino`) |
| Clic su di lei | si risveglia e torna a `riposo` |

Le clip sono WebM VP9 con trasparenza, ottenute da video IA su fondo verde con `tools/make-video-assets.py` (chroma key + loop senza stacco; servono `ffmpeg` e `pip install numpy pillow`).

## Più personaggi

Ogni personaggio è una cartella in `assets/characters/<id>/` (oggi c'è `zinny`). Dal menu nella barra in alto, voce **Personaggio**, scegli chi vuoi vedere, oppure **Uno a caso a ogni avvio**. Condividono la stessa chat e la stessa memoria: cambia solo l'aspetto e il nome con cui si presentano.

### Aggiungerne uno
Servono un'immagine su fondo verde uniforme e, come minimo, il video `riposo`; le altre clip sono facoltative e, se mancano, il personaggio resta in `riposo`.

```bash
# 0. (facoltativo) immagine di partenza su fondo verde per il tool video;
#    con sfondi complessi usa il modello BiRefNet (pip install rembg onnxruntime scipy pillow numpy)
python tools/make-green-still.py immagine.webp video-sources/mia/mia-principale.png

# 1. immagine di riserva + volto della chat + nome
python tools/make-sprite.py assets/characters/mia immagine.png --name "Mia"

# 2. video trasparenti (clip: riposo, parla, felice, birichina, pisolino)
python tools/make-video-assets.py --out assets/characters/mia/video \
    riposo=riposo.mp4 parla=parla.mp4 felice=felice.mp4
```

Se il volto non viene ritagliato bene (capita con figure sdraiate), aggiungi `--face x,y,lato` al comando `make-sprite.py`. Se restano pezzi di mobili attaccati alla figura, c'è `--erase x0,y0,x1,y1` (frazioni 0-1). Se tutte le clip nascono dalla stessa immagine, passa `--lie none` a `make-video-assets.py`. Poi `npm start` per provare: il nuovo personaggio compare da solo nel menu.

## Personalizzare

I file si trovano in `~/Library/Application Support/zinny/`:

- `persona.md` – il carattere di Zinny (dolce e ironica, ti dà del tu). Modificalo dal menu, vale dalla prossima risposta.
- `config.json` – `model` (predefinito `claude-haiku-5-5`, veloce ed economico), `maxTokens`, `voice`.
- `history.json` – la memoria delle conversazioni (ultimi 60 messaggi).

## Struttura

- `main.js` – finestra trasparente, chiave API, memoria, chiamata a Claude in streaming
- `renderer/` – riproduzione delle clip con dissolvenze e chat
- `assets/characters/<id>/` – un personaggio: `character.json`, `face.png`, `sprite.png`, `video/*.webm`
- `video-sources/` – immagini di partenza su fondo verde per generare i video
- `tools/make-sprite.py` – crea immagine di riserva e volto di un personaggio
- `tools/make-video-assets.py` – trasforma i video in clip trasparenti

## Costi

L'API si paga a consumo: con messaggi brevi e un modello leggero, di solito pochi centesimi al giorno.
