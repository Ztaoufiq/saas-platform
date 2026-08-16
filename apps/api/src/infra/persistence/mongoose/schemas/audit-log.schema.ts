import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

@Schema({ timestamps: true, collection: 'audit_logs' })
export class AuditLog {
  @Prop({ required: true, index: true })
  tenantId: string;

  @Prop({ required: true })
  actorId: string;

  @Prop({ required: true, enum: ['CREATE', 'UPDATE', 'DELETE', 'AUTH'] })
  action: string;

  @Prop({ required: true })
  resource: string;

  @Prop({ type: Object })
  payload?: Record<string, unknown>;

  createdAt?: Date;
}

export type AuditLogDocument = HydratedDocument<AuditLog>;
export const AuditLogSchema = SchemaFactory.createForClass(AuditLog);
