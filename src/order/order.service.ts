import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Order, OrderDocument, OrderStatus } from './schemas/order.schema';
import { CreateOrderDto } from './dto/create-order.dto';
import { UpdateOrderDto } from './dto/update-order.dto';
import { Product, ProductDocument } from '../product/schemas/product.schema';
import { User, UserDocument } from 'src/auth/schemas/user.schema';
import { NotificationsGateway } from 'src/notifications/notifications.gateway';
import { NotificationsService } from 'src/notifications/notifications.service';
import { NotificationType } from 'src/notifications/schemas/notifications.schema';

interface ProductVariant {
  color: string;
  sizes: string[];
  stock: number;
}

@Injectable()
export class OrderService {
  constructor(
    @InjectModel(Order.name) private orderModel: Model<OrderDocument>,
    @InjectModel(Product.name) private productModel: Model<ProductDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    private readonly notificationsService: NotificationsService,
    private readonly notificationsGateway: NotificationsGateway,
  ) {}

  async create(dto: CreateOrderDto, userId: string): Promise<Order> {
    let totalAmount = 0;
    const items: Order['items'] = [];

    const session = await this.orderModel.db.startSession();
    session.startTransaction();

    try {
      const user = await this.userModel.findById(userId).session(session);
      if (!user) throw new NotFoundException('User not found');

      for (const item of dto.items) {
        const product = await this.productModel
          .findById(item.product)
          .session(session);
        if (!product)
          throw new NotFoundException(`Product not found: ${item.product}`);

        let selectedVariant: ProductVariant | undefined;

        if (item.color && item.size) {
          selectedVariant = product.variants.find(
            (v) =>
              v.color === item.color &&
              item.size !== undefined &&
              v.sizes.includes(item.size),
          );

          if (!selectedVariant) {
            throw new BadRequestException(
              `Variant not found for ${product.name} (${item.color}, ${item.size})`,
            );
          }

          if (selectedVariant.stock < item.quantity) {
            throw new BadRequestException(
              `Not enough stock for ${product.name} (${item.color}, ${item.size})`,
            );
          }

          selectedVariant.stock -= item.quantity;
        } else {
          if (product.stock < item.quantity) {
            throw new BadRequestException(
              `Not enough stock for product: ${product.name}`,
            );
          }
          product.stock -= item.quantity;
        }

        const subtotal = product.price * item.quantity;
        totalAmount += subtotal;

        items.push({
          product: product._id as Types.ObjectId,
          color: item.color,
          size: item.size,
          quantity: item.quantity,
          price: product.price,
          subtotal,
        });

        await product.save({ session });
      }

      // ✅ Apply discount
      totalAmount -= dto.discount || 0;

      // ✅ Loyalty points logic
      let pointsUsed = dto.pointsUsed || 0;

      // Deduct points if used
      if (pointsUsed > 0) {
        if (user.loyaltyPoints < pointsUsed) {
          throw new ForbiddenException('Not enough loyalty points');
        }
        user.loyaltyPoints -= pointsUsed;
        totalAmount = Math.max(0, totalAmount - pointsUsed); // each point = $1
      }

      // ✅ Always earn points (5% of what user actually paid in money)
      if (totalAmount > 0) {
        const earned = Math.floor(totalAmount * 0.05);
        user.loyaltyPoints += earned;
      }

      const order = new this.orderModel({
        user: new Types.ObjectId(userId),
        items,
        totalAmount,
        pointsUsed,
        discount: dto.discount || 0,
        status: dto.status || OrderStatus.PENDING,
      });

      await order.save({ session });
      await user.save({ session });

      await session.commitTransaction();

      // persist notification in DB
      const notification = await this.notificationsService.create({
        type: NotificationType.ORDER_CREATED,
        title: 'New order placed',
        message: `${user.name ?? 'Customer'} placed an order of $${totalAmount.toFixed(2)}`,
        recipient: null, // or specific admin user id if you target a recipient
        orderId: order._id,
      });

      // broadcast to live clients
      this.notificationsGateway.broadcastNewNotification({
        id: notification._id.toString(),
        type: notification.type,
        title: notification.title,
        message: notification.message,
        orderId: order._id.toString(),
        createdAt: notification.createdAt,
        read: notification.read,
      });

      return order;
    } catch (err) {
      await session.abortTransaction();
      throw err;
    } finally {
      session.endSession();
    }
  }

  async findAll(page = 1, limit = 10): Promise<Order[]> {
    return this.orderModel
      .find()
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('user', 'name email')
      .populate('items.product', 'name price');
  }

  async findOne(id: string): Promise<Order> {
    const order = await this.orderModel
      .findById(id)
      .populate('user', 'name email')
      .populate('items.product', 'name price');
    if (!order) throw new NotFoundException('Order not found');

    return order;
  }

  async update(
    id: string,
    dto: UpdateOrderDto,
    adminId: string,
  ): Promise<Order> {
    const order = await this.orderModel.findById(id);
    if (!order) throw new NotFoundException('Order not found');

    if (dto.status) order.status = dto.status;
    order.set({ ...dto, updatedBy: adminId });

    await order.save();
    return order;
  }

  async remove(id: string): Promise<void> {
    const result = await this.orderModel.findByIdAndDelete(id);
    if (!result) throw new NotFoundException('Order not found');
  }
}
