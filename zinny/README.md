# Zinny 🌿

Assistente animata che vive sul desktop del Mac: passeggia sul bordo basso dello schermo, al clic si apre una chat e risponde tramite l'API di Claude.

## Avvio

Serve Node.js (`node -v`). Dal Terminale, dentro questa cartella:

```bash
npm install
npm start
```

La prima volta clicca su Zinny e incolla la tua chiave API Anthropic (`sk-ant-…`, la crei su console.anthropic.com). Viene cifrata con il Portachiavi di macOS e non finisce mai nel codice.

## Uso

| Azione | Cosa succede |
|---|---|
| Clic su Zinny | apre o chiude la chat |
| `⌥⌘Z` | apre la chat da qualsiasi app |
| `Esc` | chiude la chat |
| Icona nella barra dei menu | voce on/off, personalità, cambio chiave, cancella memoria, esci |

Dopo 45 secondi di inattività Zinny si sdraia a fare un pisolino 😴

## Personalizzare

I file si trovano in `~/Library/Application Support/zinny/`:

- `persona.md` – il carattere di Zinny (dolce e ironica, ti dà del tu). Modificalo dal menu, vale dalla prossima risposta.
- `config.json` – `model` (predefinito `claude-haiku-5-5`, veloce ed economico), `maxTokens`, `voice`.
- `history.json` – la memoria delle conversazioni (ultimi 60 messaggi).

## Struttura

- `main.js` – finestra trasparente, chiave API, memoria, chiamata a Claude in streaming
- `renderer/` – animazioni (camminata a saltelli, respiro, pisolino) e chat
- `assets/` – sprite ritagliati dalle illustrazioni
- `tools/make-assets.py` – rigenera gli sprite da nuove immagini

## Costi

L'API si paga a consumo: con messaggi brevi e un modello leggero, di solito pochi centesimi al giorno.
