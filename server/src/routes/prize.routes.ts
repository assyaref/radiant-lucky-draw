/**
 * Prize Routes
 */

import { Router } from 'express';
import { PrizeController } from '../controllers';
import { createAuthenticate, requirePermission, validate } from '../middlewares';
import { TokenService } from '../services';
import { PERMISSIONS } from '../auth';
import { createPrizeSchema, updatePrizeSchema, bulkDeletePrizesSchema } from '../validators';

export function createPrizeRoutes(
  prizeController: PrizeController,
  tokenService: TokenService,
): Router {
  const router = Router();
  const authenticate = createAuthenticate(tokenService);

  router.use(authenticate);

  router.get('/active', prizeController.findActive);
  router.get('/', prizeController.findAll);
  router.get('/:id', prizeController.findById);
  router.post('/', validate({ body: createPrizeSchema.shape.body }), prizeController.create);
  router.put('/:id', validate({ body: updatePrizeSchema.shape.body }), prizeController.update);
  router.delete(
    '/bulk',
    requirePermission(PERMISSIONS.PRIZE_DELETE),
    validate({ body: bulkDeletePrizesSchema.shape.body }),
    prizeController.deleteMany,
  );
  router.delete('/:id', prizeController.delete);

  return router;
}
