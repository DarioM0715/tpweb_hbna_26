import { Controller, Get, Post, Body, Patch, Param, Delete, Query } from '@nestjs/common';
import { LocationsRequestService } from './locations-request.service.js';
import { createLocationsRequestSchema, type CreateLocationsRequestDto } from './dto/create-locations-request.dto.js';
import { updateLocationsRequestSchema, type UpdateLocationsRequestDto } from './dto/update-locations-request.dto.js';
import { paginationQuerySchema, type PaginationQueryDto } from '../common/dto/pagination.dto.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { Role } from '../generated/prisma/enums.js';

@Controller('locations-request')
export class LocationsRequestController {
  constructor(private readonly locationsRequestService: LocationsRequestService) {}

  @Roles(Role.user, Role.manager)
  @Post()
  createLocationRequest(@Body({ schema: createLocationsRequestSchema }) createLocationsRequestDto: CreateLocationsRequestDto) {
    return this.locationsRequestService.create(createLocationsRequestDto);
  }

  @Roles(Role.user, Role.manager)
  @Get()
  getAllLocationRequests(@Query({ schema: paginationQuerySchema }) query: PaginationQueryDto) {
    return this.locationsRequestService.findAll(query);
  }

  @Roles(Role.user, Role.manager)
  @Get(':id')
  getLocationRequest(@Param('id') id: string) {
    return this.locationsRequestService.findOne(id);
  }

  @Roles(Role.manager)
  @Patch(':id')
  updateLocationRequest(@Param('id') id: string, @Body({ schema: updateLocationsRequestSchema }) updateLocationsRequestDto: UpdateLocationsRequestDto) {
    return this.locationsRequestService.update(id, updateLocationsRequestDto);
  }

  @Roles(Role.manager)
  @Delete(':id')
  removeLocationRequest(@Param('id') id: string) {
    return this.locationsRequestService.remove(id);
  }
}
