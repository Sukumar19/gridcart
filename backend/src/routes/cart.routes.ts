import { Router } from 'express';
import * as cart from '../controllers/cart.controller';
import { customerPhotoUpload } from '../middleware/upload';
import { createCartLimiters } from '../middleware/rate-limit';

export function createCartRouter() {
  const limiters = createCartLimiters();
  const router = Router();

  // A cart belongs to one visitor and must never be stored by a browser or CDN cache.
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  router.get('/', cart.show);
  router.post('/items', cart.add);
  router.patch('/items/:id', cart.update);
  router.delete('/items/:id', cart.remove);
  router.post('/photos', limiters.upload, customerPhotoUpload, cart.uploadPhoto);
  router.delete('/photos/:id', cart.removePhoto);

  return router;
}

export const photosRouter = Router();
photosRouter.get('/:id/file', cart.photoFile);
