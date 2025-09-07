import {
  IsArray,
  IsNumber,
  IsOptional,
  IsEnum,
  ValidateNested,
  Min,
  IsString,
} from "class-validator";
import { Type } from "class-transformer";
import { OrderStatus } from "../schemas/order.schema";

class OrderItemDto {
  @IsString()
  product: string;

  @IsNumber()
  @Min(1)
  quantity: number;

  @IsOptional()
  @IsString()
  color?: string;

  @IsOptional()
  @IsString()
  size?: string;
}

export class CreateOrderDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  items: OrderItemDto[];

  @IsOptional()
  @IsNumber()
  pointsUsed?: number;

  @IsOptional()
  @IsNumber()
  discount?: number;

  @IsOptional()
  @IsEnum(OrderStatus)
  status?: OrderStatus;
}
