import { Type } from 'class-transformer';
import { IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';

export class PaginationQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => String)
  @IsString()
  lastId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class PaginationResponse {
  page!: number;
  limit!: number;
  totalItem!: number;
  totalPage!: number;
  canNext!: boolean;
  canPrev!: boolean;
}

export class CursorBasedPagiResponse {
  limit!: number;
  lastId!: string;
  hasNextPage!: boolean;
}
