import { IsString, IsUUID } from 'class-validator';

export class InitiatePaymentDto {
  @IsUUID()
  bookingId!: string;
}

export class ConfirmPaymentDto {
  @IsUUID()
  paymentIntentId!: string;

  @IsString()
  txHash!: string;
}
