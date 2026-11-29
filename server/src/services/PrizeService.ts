/**
 * Prize Service
 */

import { PrizeRepository } from '../repositories';
import { NotFoundError } from '../utils';
import type { Prize } from '../entities';
import type {
  CreatePrizeRequest,
  UpdatePrizeRequest,
  PrizeResponse,
  BulkDeletePrizesResponse,
} from '../dto';

export class PrizeService {
  constructor(private prizeRepository: PrizeRepository) {}

  async findAll(page: number = 1, limit: number = 20) {
    return this.prizeRepository.paginate(page, limit);
  }

  async findActive() {
    return this.prizeRepository.findActive();
  }

  async findById(id: string): Promise<PrizeResponse> {
    const prize = await this.prizeRepository.findById(id);
    if (!prize) throw new NotFoundError('Prize', id);
    return this.toResponse(prize);
  }

  async create(data: CreatePrizeRequest): Promise<PrizeResponse> {
    const prize = await this.prizeRepository.create({
      ...data,
      description: data.description ?? null,
      currency: data.currency || 'USD',
      remaining: data.quantity,
      probability: data.probability ?? 0,
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    return this.toResponse(prize);
  }

  async update(id: string, data: UpdatePrizeRequest): Promise<PrizeResponse> {
    const updateData: Partial<Prize> = { ...data, updatedAt: new Date().toISOString() };
    if (data.quantity !== undefined) {
      const current = await this.prizeRepository.findById(id);
      if (current) {
        const claimed = Math.max(0, current.quantity - current.remaining);
        updateData.remaining = Math.max(0, data.quantity - claimed);
      }
    }
    const prize = await this.prizeRepository.update(id, updateData);
    if (!prize) throw new NotFoundError('Prize', id);
    return this.toResponse(prize);
  }

  async delete(id: string): Promise<void> {
    const deleted = await this.prizeRepository.delete(id);
    if (!deleted) throw new NotFoundError('Prize', id);
  }

  async deleteMany(ids: string[]): Promise<BulkDeletePrizesResponse> {
    const uniqueIds = [...new Set(ids)];
    const deleted = await this.prizeRepository.deleteMany(uniqueIds);
    return { deleted, skipped: uniqueIds.length - deleted };
  }

  private toResponse(p: any): PrizeResponse {
    return {
      id: p.id,
      eventId: p.eventId ?? null,
      name: p.name,
      description: p.description,
      value: p.value,
      currency: p.currency,
      quantity: p.quantity,
      remaining: p.remaining,
      imageUrl: p.imageUrl,
      sponsor: p.sponsor,
      tier: p.tier,
      probability: p.probability ?? 0,
      isActive: p.isActive,
      createdAt: p.createdAt,
    };
  }
}
