import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';

export class bigIntIdDto {
  @IsNotEmpty()
  @IsString()
  @MaxLength(19)
  @Matches(/^\d+$/)
  id!: string;
}

export class userIdDto {
  @IsNotEmpty()
  @IsString()
  @MaxLength(19)
  @Matches(/^\d+$/)
  userId!: string;
}

export class DeviceIdDto {
  @IsNotEmpty()
  @IsString()
  @MaxLength(19)
  @Matches(/^\d+$/)
  deviceId!: string;
}
