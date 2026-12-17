// Agent cards as files (PLAN.md 5.28): reading a picked or dropped `.png` / `.json`, and writing one. The card's
// format and its checks are in `@rumpus/protocol` (`cards.ts`); this is the page's side: files, pictures, canvas.
import { CARD_MAX_BYTES, type CardDraft, cardPng, isPng, parseCard, parseCardPng, toCard } from '@rumpus/protocol';
import { readPicture } from '../people/pictures';

export interface ReadCard {
  draft: CardDraft;
  /** The picture to give the agent once it is saved, ready for the core (cut to an avatar). */
  picture?: string;
}

function dataUrlFile(url: string): File | undefined {
  const m = /^data:(image\/[\w.+-]+);base64,(.+)$/.exec(url);
  if (!m?.[1] || !m[2]) return undefined;
  try {
    const bin = atob(m[2]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new File([bytes], 'card', { type: m[1] });
  } catch {
    return undefined;
  }
}

async function avatarOf(file: File | undefined): Promise<string | undefined> {
  if (!file) return undefined;
  try {
    return await readPicture(file, 'avatar');
  } catch {
    return undefined;
  }
}

/** A card from a file; undefined when the file is not a card Rumpus reads. */
export async function readCardFile(file: File): Promise<ReadCard | undefined> {
  if (file.size > CARD_MAX_BYTES) return undefined;
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (isPng(bytes)) {
    const draft = parseCardPng(bytes);
    if (!draft) return undefined;
    const picture = await avatarOf(new File([bytes], file.name, { type: 'image/png' }));
    return { draft, ...(picture ? { picture } : {}) };
  }
  return readCardText(new TextDecoder().decode(bytes));
}

/** A card from pasted or read JSON text. */
export async function readCardText(text: string): Promise<ReadCard | undefined> {
  const draft = parseCard(text.trim());
  if (!draft) return undefined;
  const { avatar, ...rest } = draft;
  const picture = await avatarOf(avatar ? dataUrlFile(avatar) : undefined);
  return { draft: rest, ...(picture ? { picture } : {}) };
}

function pngOf(src: string): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, img.naturalWidth);
      canvas.height = Math.max(1, img.naturalHeight);
      canvas.getContext('2d')?.drawImage(img, 0, 0);
      canvas.toBlob((blob) => {
        if (!blob) reject(new Error('png'));
        else void blob.arrayBuffer().then((b) => resolve(new Uint8Array(b)));
      }, 'image/png');
    };
    img.onerror = () => reject(new Error('image'));
    img.src = src;
  });
}

/**
 * Writes the card where the person picks: a PNG with the card inside when there is a picture (it opens in
 * SillyTavern too), else JSON. False when nothing was written.
 */
export async function saveCardFile(draft: CardDraft, picture: string | undefined): Promise<boolean> {
  const card = toCard(draft);
  const name = draft.handle || 'agent';
  if (picture) {
    const png = cardPng(await pngOf(picture), card);
    return window.rumpus.shell.saveFile(`${name}.png`, png);
  }
  return window.rumpus.shell.saveFile(`${name}.json`, new TextEncoder().encode(JSON.stringify(card, null, 2)));
}

/** The card as JSON for the clipboard (without a picture, to keep it short). */
export function cardText(draft: CardDraft): string {
  const { avatar: _a, ...card } = toCard(draft);
  return JSON.stringify(card, null, 2);
}
