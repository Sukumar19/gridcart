import type { Request, Response } from 'express';
import { CART_COOKIE, setCartCookie } from '../lib/cookies';
import { addItem, addPhoto, deletePhoto, findPhotoFile, getCart, removeItem, updateItem, type CartOwner, type Mutation } from '../services/cart.service';
import { HttpError } from '../utils/http-error';
import { addItemSchema, idParam, updateItemSchema } from '../validators/cart.validators';

// Signed-in customers use their account cart; everyone else uses the random cookie issued with their first item.
export function cartOwnerOf(req: Request): CartOwner | null {
  if (req.auth) return { userId: req.auth.user.id };
  const token: unknown = req.cookies?.[CART_COOKIE];
  return typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token) ? { guestToken: token } : null;
}

async function respond(res: Response, status: number, mutation: Mutation) {
  if (mutation.newToken) setCartCookie(res, mutation.newToken);
  res.status(status).json({ cart: await getCart(mutation.owner) });
}

export async function show(req: Request, res: Response) {
  res.json({ cart: await getCart(cartOwnerOf(req)) });
}

export async function add(req: Request, res: Response) {
  await respond(res, 201, await addItem(cartOwnerOf(req), addItemSchema.parse(req.body)));
}

export async function update(req: Request, res: Response) {
  const { quantity } = updateItemSchema.parse(req.body);
  await respond(res, 200, await updateItem(cartOwnerOf(req), idParam.parse(req.params.id), quantity));
}

export async function remove(req: Request, res: Response) {
  await respond(res, 200, await removeItem(cartOwnerOf(req), idParam.parse(req.params.id)));
}

export async function uploadPhoto(req: Request, res: Response) {
  const file = (req.files as Express.Multer.File[] | undefined)?.[0];
  if (!file) throw new HttpError(400, 'NO_FILE', 'Choose a photo to upload');
  const { newToken, photo } = await addPhoto(cartOwnerOf(req), file.buffer);
  if (newToken) setCartCookie(res, newToken);
  res.status(201).json({ photo });
}

export async function removePhoto(req: Request, res: Response) {
  await deletePhoto(cartOwnerOf(req), idParam.parse(req.params.id));
  res.status(204).end();
}

export async function photoFile(req: Request, res: Response) {
  const photoId = idParam.parse(req.params.id);
  const { file, mimeType } = await findPhotoFile(photoId, {
    owner: cartOwnerOf(req),
    isAdmin: req.auth?.user.role === 'ADMIN',
  });
  // ?download=1 makes the browser save the file (a plain link cannot do that across origins).
  const extension = mimeType === 'image/jpeg' ? 'jpg' : mimeType.replace('image/', '');
  const disposition = req.query.download === '1' ? `attachment; filename="customer-photo-${photoId.slice(0, 8)}.${extension}"` : 'inline';

  await new Promise<void>((resolve, reject) => {
    res.sendFile(
      file,
      {
        dotfiles: 'deny',
        headers: {
          'Content-Type': mimeType,
          'Content-Disposition': disposition,
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
          // The shop frontend is a different origin on the same site, and helmet's default would block it.
          'Cross-Origin-Resource-Policy': 'same-site',
        },
      },
      (err) => (err ? reject(err) : resolve()),
    );
  }).catch((err: NodeJS.ErrnoException) => {
    throw err.code === 'ENOENT' ? new HttpError(404, 'NOT_FOUND', 'Photo not found') : err;
  });
}
