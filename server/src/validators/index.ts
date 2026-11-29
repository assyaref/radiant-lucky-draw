/**
 * Validators barrel export
 */

export { loginSchema, registerSchema, refreshSchema, revokeSessionSchema } from './auth.validator';

export { createParticipantSchema, updateParticipantSchema } from './participant.validator';
export { createPrizeSchema, updatePrizeSchema, bulkDeletePrizesSchema } from './prize.validator';
export { createDrawSchema, updateDrawStatusSchema } from './draw.validator';
export { updateSettingsSchema } from './settings.validator';
export {
  createBoothParticipantSchema,
  uploadPhotoSchema,
  spinSchema,
  updateClaimStatusSchema,
} from './booth.validator';
export {
  listUsersSchema,
  createUserSchema,
  updateUserSchema,
  resetPasswordSchema,
  changePasswordSchema,
  userIdParamSchema,
} from './user.validator';
export { nameSpinSchema } from './nameSpin.validator';
export { updateMonitorStateSchema, uploadMonitorAssetSchema } from './monitor.validator';
