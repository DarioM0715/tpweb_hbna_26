import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service.js';
import { LocationRequestStatus, Role } from '../generated/prisma/enums.js';
import type { CreateLocationsRequestDto } from './dto/create-locations-request.dto.js';
import { LocationsRequestService } from './locations-request.service.js';

describe('LocationsRequestService', () => {
  let service: LocationsRequestService;

  const prisma = {
    locationRequest: {
      create: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
  };

  const owner = { id: 'user-1', role: Role.user };
  const otherUser = { id: 'user-2', role: Role.user };
  const manager = { id: 'manager-1', role: Role.manager };

  const locationRequest = { id: 'request-1', applicantId: owner.id };
  const createDto: CreateLocationsRequestDto = {
    categoryId: 'category-1',
    name: 'Nueva ubicación',
    reason: 'Hace falta',
    status: LocationRequestStatus.accepted,
    latitude: 23.1,
    longitude: -82.3,
    managerId: 'manager-1',
    locationId: 'location-1',
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    prisma.locationRequest.findUnique.mockResolvedValue(locationRequest);
    prisma.locationRequest.create.mockResolvedValue({ id: locationRequest.id });
    prisma.locationRequest.update.mockResolvedValue({ id: locationRequest.id });
    prisma.locationRequest.delete.mockResolvedValue({ id: locationRequest.id });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LocationsRequestService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<LocationsRequestService>(LocationsRequestService);
  });

  it('asigna el solicitante autenticado y fuerza el estado pendiente', async () => {
    await service.create(createDto, owner);

    expect(prisma.locationRequest.create).toHaveBeenCalledWith({
      data: {
        categoryId: createDto.categoryId,
        name: createDto.name,
        reason: createDto.reason,
        latitude: createDto.latitude,
        longitude: createDto.longitude,
        status: LocationRequestStatus.pending,
        applicantId: owner.id,
      },
    });
  });

  it('permite a un administrador crear con estado y gestor', async () => {
    await service.create(createDto, manager);

    expect(prisma.locationRequest.create).toHaveBeenCalledWith({
      data: { ...createDto, applicantId: manager.id },
    });
  });

  it('permite al solicitante editar el contenido y cancelar', async () => {
    await service.update(
      locationRequest.id,
      { name: 'Otro nombre', status: LocationRequestStatus.cancelled },
      owner,
    );

    expect(prisma.locationRequest.update).toHaveBeenCalledWith({
      where: { id: locationRequest.id },
      data: { name: 'Otro nombre', status: LocationRequestStatus.cancelled },
    });
  });

  it('impide al solicitante aceptar su propia solicitud', async () => {
    await service.update(
      locationRequest.id,
      {
        status: LocationRequestStatus.accepted,
        managerId: manager.id,
        locationId: 'location-1',
      },
      owner,
    );

    expect(prisma.locationRequest.update).toHaveBeenCalledWith({
      where: { id: locationRequest.id },
      data: {},
    });
  });

  it('permite a un administrador actualizar cualquier campo', async () => {
    const data = {
      status: LocationRequestStatus.accepted,
      managerId: manager.id,
      locationId: 'location-1',
    };

    await service.update(locationRequest.id, data, manager);

    expect(prisma.locationRequest.update).toHaveBeenCalledWith({
      where: { id: locationRequest.id },
      data,
    });
  });

  it('rechaza editar la solicitud de otro usuario', async () => {
    await expect(
      service.update(locationRequest.id, { name: 'X' }, otherUser),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.locationRequest.update).not.toHaveBeenCalled();
  });

  it('rechaza eliminar la solicitud de otro usuario', async () => {
    await expect(
      service.remove(locationRequest.id, otherUser),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.locationRequest.delete).not.toHaveBeenCalled();
  });
});
