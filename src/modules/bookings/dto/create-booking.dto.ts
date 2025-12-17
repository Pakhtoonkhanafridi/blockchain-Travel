import { IsIn, IsNotEmpty, IsString, Length, Matches } from 'class-validator';

export class CreateBookingDto {
  @IsString()
  @IsNotEmpty()
  origin!: string;

  @IsString()
  @IsNotEmpty()
  destination!: string;

  @IsString()
  @IsNotEmpty()
  travelDate!: string;

  @IsString()
  @IsNotEmpty()
  airlineCode!: string;

  @IsString()
  @IsNotEmpty()
  flightNumber!: string;

  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/)
  baseFare!: string;

  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/)
  taxes!: string;

  @IsString()
  @IsIn(['USDC'])
  currency!: 'USDC';

  @IsString()
  @Length(42, 42)
  @Matches(/^0x[a-fA-F0-9]{40}$/)
  airlineWallet!: string;
}
