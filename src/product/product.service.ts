import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Product, ProductDocument } from './schemas/product.schema';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';

@Injectable()
export class ProductService {
  constructor(
    @InjectModel(Product.name) private productModel: Model<ProductDocument>,
  ) {}

  async create(dto: CreateProductDto, userId: string): Promise<Product> {
    const product = new this.productModel({
      ...dto,
      createdBy: userId,
    });
    return product.save();
  }

  async findAll(
    page = 1,
    limit = 10,
  ): Promise<{ data: Product[]; total: number }> {
    const skip = (page - 1) * limit;
    const [data, total] = await Promise.all([
      this.productModel
        .find()
        .populate('createdBy', 'name email')
        .populate('updatedBy', 'name email')
        .skip(skip)
        .limit(limit)
        .exec(),
      this.productModel.countDocuments(),
    ]);
    return { data, total };
  }

  async findOne(id: string): Promise<Product> {
    console.log('🔎 Incoming ID:', id, 'Length:', id.length);
    const product = await this.productModel
      .findById(id)
      .populate('category')
      .populate('createdBy', 'name email')
      .populate('updatedBy', 'name email');
    if (!product) throw new NotFoundException('Product not found');
    return product;
  }

  async update(
    id: string,
    dto: UpdateProductDto,
    userId: string,
  ): Promise<Product> {
    const product = await this.productModel.findByIdAndUpdate(
      id,
      { ...dto, updatedBy: userId },
      { new: true },
    );
    if (!product) throw new NotFoundException('Product not found');
    return product;
  }

  async remove(id: string): Promise<void> {
    const result = await this.productModel.findByIdAndDelete(id);
    if (!result) throw new NotFoundException('Product not found');
  }
  async filter(
    filters: {
      color?: string;
      size?: string;
      category?: string;
      minPrice?: number;
      maxPrice?: number;
    },
    page = 1,
    limit = 10,
  ): Promise<{ data: Product[]; total: number }> {
    const skip = (page - 1) * limit;

    const query: any = {};

    if (filters.category) {
      query.category = filters.category;
    }

    if (filters.color || filters.size) {
      query.variants = { $elemMatch: {} };
      if (filters.color) query.variants.$elemMatch.color = filters.color;
      if (filters.size) query.variants.$elemMatch.sizes = filters.size;
    }


    if (filters.minPrice !== undefined || filters.maxPrice !== undefined) {
      query.price = {};
      if (filters.minPrice !== undefined) query.price.$gte = filters.minPrice;
      if (filters.maxPrice !== undefined) query.price.$lte = filters.maxPrice;
    }

    const [data, total] = await Promise.all([
      this.productModel
        .find(query)
        .populate('createdBy', 'name email')
        .populate('updatedBy', 'name email')
        .skip(skip)
        .limit(limit)
        .exec(),
      this.productModel.countDocuments(query),
    ]);

    return { data, total };
  }
}
