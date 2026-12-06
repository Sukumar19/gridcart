import type { Request, Response } from 'express';
import { clearSessionCookie } from '../lib/cookies';
import * as account from '../services/account.service';
import { idParam } from '../validators/cart.validators';
import { accountOrdersQuerySchema, addressCreateSchema, addressUpdateSchema, deleteAccountSchema, profileSchema } from '../validators/account.validators';

// The account router is behind requireAuth, so req.auth is always present here.
const me = (req: Request) => req.auth!.user;

export async function updateProfile(req: Request, res: Response) {
  res.json({ user: await account.updateProfile(me(req).id, profileSchema.parse(req.body)) });
}

export async function listAddresses(req: Request, res: Response) {
  res.json({ addresses: await account.listAddresses(me(req).id) });
}

export async function createAddress(req: Request, res: Response) {
  res.status(201).json({ address: await account.createAddress(me(req).id, addressCreateSchema.parse(req.body)) });
}

export async function updateAddress(req: Request, res: Response) {
  res.json({ address: await account.updateAddress(me(req).id, idParam.parse(req.params.id), addressUpdateSchema.parse(req.body)) });
}

export async function makeDefault(req: Request, res: Response) {
  res.json({ address: await account.setDefaultAddress(me(req).id, idParam.parse(req.params.id)) });
}

export async function removeAddress(req: Request, res: Response) {
  await account.deleteAddress(me(req).id, idParam.parse(req.params.id));
  res.status(204).end();
}

export async function listOrders(req: Request, res: Response) {
  const { page, pageSize } = accountOrdersQuerySchema.parse(req.query);
  res.json(await account.listMyOrders(me(req).id, page, pageSize));
}

export async function deleteAccount(req: Request, res: Response) {
  await account.deleteAccount(me(req), deleteAccountSchema.parse(req.body).password);
  clearSessionCookie(res);
  res.status(204).end();
}
