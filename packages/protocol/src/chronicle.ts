import { z } from 'zod';
import { count, id } from './shared.ts';

export const ChroniclePatchSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('STAMP'), definitionId: id, stamp: z.enum(['WAX','SILVER']) }),
  z.strictObject({ type: z.literal('CARVE'), inscription: z.string().regex(/^[\p{L}\p{N}· ，。！]{1,20}$/u) }),
]);
export type ChroniclePatch = z.infer<typeof ChroniclePatchSchema>;
export const ChronicleSchema = z.strictObject({
  groupId: id,
  revision: count,
  patches: z.array(ChroniclePatchSchema).max(24),
});
export type Chronicle = z.infer<typeof ChronicleSchema>;
