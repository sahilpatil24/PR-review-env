import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { Task } from './task.entity';

@Injectable()
export class TasksService {
  constructor(
    @InjectRepository(Task) private readonly repo: Repository<Task>,
  ) {}

  findAll(ownerId: string): Promise<Task[]> {
    return this.repo.find({ where: { ownerId }, order: { createdAt: 'DESC' } });
  }

  create(ownerId: string, dto: CreateTaskDto): Promise<Task> {
    return this.repo.save(this.repo.create({ ...dto, ownerId }));
  }

  async update(ownerId: string, id: string, dto: UpdateTaskDto): Promise<Task> {
    const task = await this.findOwned(ownerId, id);
    Object.assign(task, dto);
    return this.repo.save(task);
  }

  async remove(ownerId: string, id: string): Promise<void> {
    const task = await this.findOwned(ownerId, id);
    await this.repo.remove(task);
  }

  private async findOwned(ownerId: string, id: string): Promise<Task> {
    const task = await this.repo.findOne({ where: { id, ownerId } });
    if (!task) {
      throw new NotFoundException('Task not found');
    }
    return task;
  }
}
