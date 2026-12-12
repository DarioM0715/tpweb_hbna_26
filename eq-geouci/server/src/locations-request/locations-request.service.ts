import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { PaginationQueryDto } from '../common/dto/pagination.dto.js';
import { buildPagination, toPaginatedResult } from '../common/helpers/pagination.helpers.js';
import { buildOrderBy } from '../common/helpers/pagination.helpers.js';
import {
  assertOwner,
  isManager,
  type CurrentUser,
} from '../common/helpers/ownership.helpers.js';
import { LocationRequestStatus } from '../generated/prisma/enums.js';
import type { CreateLocationsRequestDto } from './dto/create-locations-request.dto.js';
import type { UpdateLocationsRequestDto } from './dto/update-locations-request.dto.js';

@Injectable()
export class LocationsRequestService {
  constructor(private readonly prisma: PrismaService) {}

  create(data: CreateLocationsRequestDto, user: CurrentUser) {
    if (isManager(user)) {
      return this.prisma.locationRequest.create({
        data: { ...data, applicantId: user.id },
      });
    }

    // Un usuario normal no puede asignarse un gestor, una ubicación ni un
    // estado distinto de `pending` al crear su solicitud.
    const createData = {
      ...data,
      applicantId: user.id,
      status: LocationRequestStatus.pending,
    };
    delete createData.managerId;
    delete createData.locationId;

    return this.prisma.locationRequest.create({ data: createData });
  }

  async findAll(query: PaginationQueryDto) {
    const { page, limit, skip, take } = buildPagination(query.page, query.limit);
    const where = query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: 'insensitive' as const } },
            { description: { contains: query.search,   mode: 'insensitive' as const } },
            { reason: { contains: query.search, mode: 'insensitive' as const } },
          ],
        }
      : undefined;
    const orderBy = buildOrderBy(
      query.sort,
      query.order,
      ['name', 'status', 'created_at'] as const,
      'created_at',
    );

    const [total, data] = await Promise.all([
      this.prisma.locationRequest.count({ where }),
      this.prisma.locationRequest.findMany({ where, skip, take, orderBy }),
    ]);

    return toPaginatedResult(data, total, page, limit);
  }

  async findOne(id: string) {
    const locationRequest = await this.prisma.locationRequest.findUnique({ where: { id } });

    if (!locationRequest) {
      throw new NotFoundException(`Solicitud de ubicación con id ${id} no encontrada`);
    }

    return locationRequest;
  }

  async update(
    id: string,
    data: UpdateLocationsRequestDto,
    user: CurrentUser,
  ) {
    const locationRequest = await this.findOne(id);
    assertOwner(
      locationRequest.applicantId,
      user,
      'Solo el solicitante o un administrador puede editar esta solicitud',
    );

    if (isManager(user)) {
      return this.prisma.locationRequest.update({ where: { id }, data });
    }

    // El solicitante solo puede editar el contenido y, si lo desea, cancelar.
    const updateData = { ...data };
    delete updateData.managerId;
    delete updateData.locationId;
    delete updateData.done_at;

    if (updateData.status !== LocationRequestStatus.cancelled) {
      delete updateData.status;
    }

    return this.prisma.locationRequest.update({
      where: { id },
      data: updateData,
    });
  }

  async remove(id: string, user: CurrentUser) {
    const locationRequest = await this.findOne(id);
    assertOwner(
      locationRequest.applicantId,
      user,
      'Solo el solicitante o un administrador puede eliminar esta solicitud',
    );

    return this.prisma.locationRequest.delete({ where: { id } });
  }
}
