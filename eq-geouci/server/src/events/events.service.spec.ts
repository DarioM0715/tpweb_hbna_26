import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service.js';
import { Role } from '../generated/prisma/enums.js';
import type { CreateEventDto } from './dto/create-event.dto.js';
import { EventsService } from './events.service.js';

describe('EventsService', () => {
  let service: EventsService;

  const prisma = {
    event: {
      create: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
  };

  const owner = { id: 'user-1', role: Role.user };
  const otherUser = { id: 'user-2', role: Role.user };
  const manager = { id: 'manager-1', role: Role.manager };

  const event = { id: 'event-1', organizerId: owner.id };
  const createDto: CreateEventDto = {
    name: 'Feria',
    start_date: new Date('2026-01-01T10:00:00Z'),
    end_date: new Date('2026-01-01T12:00:00Z'),
    its_official: false,
    outstanding: false,
    mapId: 'map-1',
    categoryId: 'category-1',
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    prisma.event.findUnique.mockResolvedValue(event);
    prisma.event.create.mockResolvedValue({ id: event.id });
    prisma.event.update.mockResolvedValue({ id: event.id });
    prisma.event.delete.mockResolvedValue({ id: event.id });

    const module: TestingModule = await Test.createTestingModule({
      providers: [EventsService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get<EventsService>(EventsService);
  });

  it('asigna el organizador autenticado al crear el evento', async () => {
    await service.create(createDto, owner);

    expect(prisma.event.create).toHaveBeenCalledWith({
      data: { ...createDto, organizerId: owner.id },
    });
  });

  it('permite editar al organizador sin cambiar el propietario', async () => {
    await service.update(event.id, { name: 'Nuevo nombre' }, owner);

    expect(prisma.event.update).toHaveBeenCalledWith({
      where: { id: event.id },
      data: { name: 'Nuevo nombre', organizerId: undefined },
    });
  });

  it('permite a un administrador editar y reasignar el organizador', async () => {
    await service.update(
      event.id,
      { name: 'Nuevo nombre', organizerId: otherUser.id },
      manager,
    );

    expect(prisma.event.update).toHaveBeenCalledWith({
      where: { id: event.id },
      data: { name: 'Nuevo nombre', organizerId: otherUser.id },
    });
  });

  it('rechaza editar un evento de otro usuario', async () => {
    await expect(
      service.update(event.id, { name: 'Nuevo nombre' }, otherUser),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.event.update).not.toHaveBeenCalled();
  });

  it('rechaza eliminar un evento de otro usuario', async () => {
    await expect(service.remove(event.id, otherUser)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prisma.event.delete).not.toHaveBeenCalled();
  });

  it('permite a un administrador eliminar cualquier evento', async () => {
    await service.remove(event.id, manager);

    expect(prisma.event.delete).toHaveBeenCalledWith({
      where: { id: event.id },
    });
  });
});
