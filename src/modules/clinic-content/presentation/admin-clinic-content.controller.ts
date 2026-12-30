import { InvalidatePublicCache } from '../../../shared/cache/public-cache-invalidation';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Audited } from '../../../shared/cross-cutting/audited.decorator';
import {
  CurrentUser,
  Requires,
} from '../../../shared/cross-cutting/decorators';
import type { AuthUser } from '../../../shared/cross-cutting/decorators';
import { toLimit } from '../../../shared/cross-cutting/pagination';
import {
  AdminClinicContactDto,
  AdminDocumentDto,
  AdminHourExceptionDto,
  AdminServiceDto,
  AdminStaffProfileDto,
} from '../application/dto/clinic-content.dto';
import {
  AdminCreateDocumentDto,
  AdminCreateHourExceptionDto,
  AdminCreateServiceDto,
  AdminCreateStaffProfileDto,
  AdminDocumentPresignDto,
  AdminReplaceDocumentDto,
  AdminReplaceHoursDto,
  AdminRequestImageUploadDto,
  AdminUpdateClinicContactDto,
  AdminUpdateDocumentDto,
  AdminUpdateHourExceptionDto,
  AdminUpdateImageDto,
  AdminUpdateServiceDto,
  AdminUpdateStaffProfileDto,
} from '../application/dto/clinic-content.requests.dto';
import { ClinicAdminService } from '../application/services/clinic-admin.service';

interface PageMeta {
  meta: {
    pagination: { limit: number; cursor: string | null; hasMore: boolean };
  };
}

@Controller('admin')
@ApiTags('Clinic')
@ApiBearerAuth()
@InvalidatePublicCache('public:clinic:')
export class AdminClinicContentController {
  constructor(private readonly admin: ClinicAdminService) {}

  // ---- Services -----------------------------------------------------------

  @Get('services')
  @Requires({ permissions: ['content:write'] })
  @ApiOperation({
    operationId: 'listAdminServices',
    summary: 'Draft and published services with images',
  })
  async listServices(
    @Query('status') status?: string,
    @Query('q') q?: string,
    @Query('category') category?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ): Promise<{ data: AdminServiceDto[] } & PageMeta> {
    const pageLimit = toLimit(limit);
    const result = await this.admin.listServices(
      {
        ...(status ? { status } : {}),
        ...(q ? { q } : {}),
        ...(category ? { category } : {}),
      },
      pageLimit,
      cursor,
    );
    return {
      data: result.data,
      meta: {
        pagination: {
          limit: pageLimit,
          cursor: result.nextCursor,
          hasMore: result.hasMore,
        },
      },
    };
  }

  @Get('services/:id')
  @Requires({ permissions: ['content:write'] })
  @ApiOperation({ operationId: 'getAdminService', summary: 'Service detail' })
  getService(@Param('id') id: string): Promise<AdminServiceDto> {
    return this.admin.getService(id);
  }

  @Post('services')
  @HttpCode(HttpStatus.CREATED)
  @Requires({ permissions: ['content:write'] })
  @Audited('content.service.create', 'Service')
  @ApiOperation({
    operationId: 'adminCreateService',
    summary: 'Create a draft service',
  })
  createService(@Body() body: AdminCreateServiceDto): Promise<AdminServiceDto> {
    return this.admin.createService(body);
  }

  @Patch('services/:id')
  @Requires({ permissions: ['content:write'] })
  @Audited('content.service.update', 'Service')
  @ApiOperation({
    operationId: 'adminUpdateService',
    summary: 'Edit a service without publishing',
  })
  updateService(
    @Param('id') id: string,
    @Body() body: AdminUpdateServiceDto,
  ): Promise<AdminServiceDto> {
    return this.admin.updateService(id, body);
  }

  @Post('services/:id/publish')
  @HttpCode(HttpStatus.OK)
  @Requires({ permissions: ['content:publish'] })
  @Audited('content.service.publish', 'Service')
  @ApiOperation({
    operationId: 'adminPublishService',
    summary: 'Publish a service (alt-text gate)',
  })
  publishService(@Param('id') id: string): Promise<AdminServiceDto> {
    return this.admin.publishService(id);
  }

  @Post('services/:id/unpublish')
  @HttpCode(HttpStatus.OK)
  @Requires({ permissions: ['content:publish'] })
  @Audited('content.service.unpublish', 'Service')
  @ApiOperation({
    operationId: 'adminUnpublishService',
    summary: 'Unpublish a service',
  })
  unpublishService(@Param('id') id: string): Promise<AdminServiceDto> {
    return this.admin.unpublishService(id);
  }

  @Post('services/:id/archive')
  @HttpCode(HttpStatus.OK)
  @Requires({ permissions: ['content:publish'] })
  @Audited('content.service.archive', 'Service')
  @ApiOperation({
    operationId: 'adminArchiveService',
    summary: 'Archive a service (off the public catalogue)',
  })
  archiveService(@Param('id') id: string): Promise<AdminServiceDto> {
    return this.admin.archiveService(id);
  }

  @Delete('services/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Requires({ permissions: ['content:delete'] })
  @Audited('content.service.delete', 'Service')
  @ApiOperation({
    operationId: 'adminDeleteService',
    summary: 'Soft-delete a service and its image',
  })
  deleteService(@Param('id') id: string): Promise<void> {
    return this.admin.deleteService(id);
  }

  // ---- Staff profiles -----------------------------------------------------

  @Get('staff-profiles')
  @Requires({ permissions: ['content:write'] })
  @ApiOperation({
    operationId: 'listAdminStaffProfiles',
    summary: 'Draft and published staff profiles',
  })
  async listStaffProfiles(
    @Query('status') status?: string,
    @Query('q') q?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ): Promise<{ data: AdminStaffProfileDto[] } & PageMeta> {
    const pageLimit = toLimit(limit);
    const result = await this.admin.listStaffProfiles(
      { ...(status ? { status } : {}), ...(q ? { q } : {}) },
      pageLimit,
      cursor,
    );
    return {
      data: result.data,
      meta: {
        pagination: {
          limit: pageLimit,
          cursor: result.nextCursor,
          hasMore: result.hasMore,
        },
      },
    };
  }

  @Get('staff-profiles/:id')
  @Requires({ permissions: ['content:write'] })
  @ApiOperation({
    operationId: 'getAdminStaffProfile',
    summary: 'Staff profile detail',
  })
  getStaffProfile(@Param('id') id: string): Promise<AdminStaffProfileDto> {
    return this.admin.getStaffProfile(id);
  }

  @Post('staff-profiles')
  @HttpCode(HttpStatus.CREATED)
  @Requires({ permissions: ['content:write'] })
  @Audited('content.staff-profile.create', 'StaffProfile')
  @ApiOperation({
    operationId: 'adminCreateStaffProfile',
    summary: 'Create a draft staff profile',
  })
  createStaffProfile(
    @Body() body: AdminCreateStaffProfileDto,
  ): Promise<AdminStaffProfileDto> {
    return this.admin.createStaffProfile(body);
  }

  @Patch('staff-profiles/:id')
  @Requires({ permissions: ['content:write'] })
  @Audited('content.staff-profile.update', 'StaffProfile')
  @ApiOperation({
    operationId: 'adminUpdateStaffProfile',
    summary: 'Edit a staff profile',
  })
  updateStaffProfile(
    @Param('id') id: string,
    @Body() body: AdminUpdateStaffProfileDto,
  ): Promise<AdminStaffProfileDto> {
    return this.admin.updateStaffProfile(id, body);
  }

  @Post('staff-profiles/:id/publish')
  @HttpCode(HttpStatus.OK)
  @Requires({ permissions: ['content:publish'] })
  @Audited('content.staff-profile.publish', 'StaffProfile')
  @ApiOperation({
    operationId: 'adminPublishStaffProfile',
    summary: 'Publish a staff profile (photo alt gate)',
  })
  publishStaffProfile(@Param('id') id: string): Promise<AdminStaffProfileDto> {
    return this.admin.publishStaffProfile(id);
  }

  @Post('staff-profiles/:id/unpublish')
  @HttpCode(HttpStatus.OK)
  @Requires({ permissions: ['content:publish'] })
  @Audited('content.staff-profile.unpublish', 'StaffProfile')
  @ApiOperation({
    operationId: 'adminUnpublishStaffProfile',
    summary: 'Unpublish a staff profile',
  })
  unpublishStaffProfile(
    @Param('id') id: string,
  ): Promise<AdminStaffProfileDto> {
    return this.admin.unpublishStaffProfile(id);
  }

  @Post('staff-profiles/:id/archive')
  @HttpCode(HttpStatus.OK)
  @Requires({ permissions: ['content:publish'] })
  @Audited('content.staff-profile.archive', 'StaffProfile')
  @ApiOperation({
    operationId: 'adminArchiveStaffProfile',
    summary: 'Archive a staff profile',
  })
  archiveStaffProfile(@Param('id') id: string): Promise<AdminStaffProfileDto> {
    return this.admin.archiveStaffProfile(id);
  }

  @Delete('staff-profiles/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Requires({ permissions: ['content:delete'] })
  @Audited('content.staff-profile.delete', 'StaffProfile')
  @ApiOperation({
    operationId: 'adminDeleteStaffProfile',
    summary: 'Soft-delete a staff profile and its photo',
  })
  deleteStaffProfile(@Param('id') id: string): Promise<void> {
    return this.admin.deleteStaffProfile(id);
  }

  // ---- Hours and exceptions ----------------------------------------------

  @Get('clinic/hours')
  @Requires({ permissions: ['content:write'] })
  @ApiOperation({
    operationId: 'getAdminClinicHours',
    summary: 'Weekly schedule and dated exceptions',
  })
  getHours() {
    return this.admin.getHours();
  }

  @Put('clinic/hours')
  @Requires({ permissions: ['content:write'] })
  @Audited('content.hours.replace', 'Clinic')
  @ApiOperation({
    operationId: 'adminReplaceClinicHours',
    summary: 'Replace the seven-day schedule atomically',
  })
  async replaceHours(@Body() body: AdminReplaceHoursDto) {
    await this.admin.replaceHours(body.standard);
    return this.admin.getHours();
  }

  @Get('clinic/hour-exceptions')
  @Requires({ permissions: ['content:write'] })
  @ApiOperation({
    operationId: 'listAdminHourExceptions',
    summary: 'Dated hour exceptions',
  })
  listExceptions(): Promise<AdminHourExceptionDto[]> {
    return this.admin.listExceptions();
  }

  @Post('clinic/hour-exceptions')
  @HttpCode(HttpStatus.CREATED)
  @Requires({ permissions: ['content:write'] })
  @Audited('content.hour-exception.create', 'Clinic')
  @ApiOperation({
    operationId: 'adminCreateHourException',
    summary: 'Create a date-range exception',
  })
  createException(
    @Body() body: AdminCreateHourExceptionDto,
  ): Promise<AdminHourExceptionDto> {
    return this.admin.createException(body);
  }

  @Patch('clinic/hour-exceptions/:id')
  @Requires({ permissions: ['content:write'] })
  @Audited('content.hour-exception.update', 'Clinic')
  @ApiOperation({
    operationId: 'adminUpdateHourException',
    summary: 'Update a date-range exception',
  })
  updateException(
    @Param('id') id: string,
    @Body() body: AdminUpdateHourExceptionDto,
  ): Promise<AdminHourExceptionDto> {
    return this.admin.updateException(id, body);
  }

  @Delete('clinic/hour-exceptions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Requires({ permissions: ['content:delete'] })
  @Audited('content.hour-exception.delete', 'Clinic')
  @ApiOperation({
    operationId: 'adminDeleteHourException',
    summary: 'Delete a date-range exception',
  })
  deleteException(@Param('id') id: string): Promise<void> {
    return this.admin.deleteException(id);
  }

  // ---- Contact ------------------------------------------------------------

  @Get('clinic/contact')
  @Requires({ permissions: ['content:write'] })
  @ApiOperation({
    operationId: 'getAdminClinicContact',
    summary: 'Clinic contact details',
  })
  getContact(): Promise<AdminClinicContactDto> {
    return this.admin.getContact();
  }

  @Patch('clinic/contact')
  @Requires({ permissions: ['content:write'] })
  @Audited('content.contact.update', 'Clinic')
  @ApiOperation({
    operationId: 'adminUpdateClinicContact',
    summary: 'Update clinic contact details',
  })
  updateContact(
    @Body() body: AdminUpdateClinicContactDto,
  ): Promise<AdminClinicContactDto> {
    return this.admin.updateContact(body);
  }

  // ---- Documents ----------------------------------------------------------

  @Get('documents')
  @Requires({ permissions: ['content:write'] })
  @ApiOperation({
    operationId: 'listAdminDocuments',
    summary: 'All documents including drafts',
  })
  async listDocuments(
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ): Promise<{ data: AdminDocumentDto[] } & PageMeta> {
    const pageLimit = toLimit(limit);
    const result = await this.admin.listDocuments(pageLimit, cursor);
    return {
      data: result.data,
      meta: {
        pagination: {
          limit: pageLimit,
          cursor: result.nextCursor,
          hasMore: result.hasMore,
        },
      },
    };
  }

  @Post('documents/presign')
  @HttpCode(HttpStatus.CREATED)
  @Requires({ permissions: ['content:write'] })
  @ApiOperation({
    operationId: 'adminPresignDocumentUpload',
    summary: 'Presign a PDF document upload',
  })
  presignDocument(@Body() body: AdminDocumentPresignDto) {
    return this.admin.presignDocument(body);
  }

  @Post('documents')
  @HttpCode(HttpStatus.CREATED)
  @Requires({ permissions: ['content:write'] })
  @Audited('content.document.create', 'Document')
  @ApiOperation({
    operationId: 'adminCreateDocument',
    summary: 'Register a version-1 document',
  })
  createDocument(
    @Body() body: AdminCreateDocumentDto,
  ): Promise<AdminDocumentDto> {
    return this.admin.createDocument(body);
  }

  @Patch('documents/:id')
  @Requires({ permissions: ['content:write'] })
  @Audited('content.document.update', 'Document')
  @ApiOperation({
    operationId: 'adminUpdateDocument',
    summary: 'Update document metadata',
  })
  updateDocument(
    @Param('id') id: string,
    @Body() body: AdminUpdateDocumentDto,
  ): Promise<AdminDocumentDto> {
    return this.admin.updateDocument(id, body);
  }

  @Post('documents/:id/publish')
  @HttpCode(HttpStatus.OK)
  @Requires({ permissions: ['content:publish'] })
  @Audited('content.document.publish', 'Document')
  @ApiOperation({
    operationId: 'adminPublishDocument',
    summary: 'Publish a document (idempotent)',
  })
  publishDocument(@Param('id') id: string): Promise<AdminDocumentDto> {
    return this.admin.publishDocument(id);
  }

  @Post('documents/:id/unpublish')
  @HttpCode(HttpStatus.OK)
  @Requires({ permissions: ['content:publish'] })
  @Audited('content.document.unpublish', 'Document')
  @ApiOperation({
    operationId: 'adminUnpublishDocument',
    summary: 'Unpublish a document (idempotent)',
  })
  unpublishDocument(@Param('id') id: string): Promise<AdminDocumentDto> {
    return this.admin.unpublishDocument(id);
  }

  @Post('documents/:id/replace')
  @HttpCode(HttpStatus.OK)
  @Requires({ permissions: ['content:write'] })
  @Audited('content.document.replace', 'Document')
  @ApiOperation({
    operationId: 'adminReplaceDocumentFile',
    summary: 'Replace the file and archive the previous version',
  })
  replaceDocument(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: AdminReplaceDocumentDto,
  ): Promise<AdminDocumentDto> {
    return this.admin.replaceDocument(id, body, user.id);
  }

  @Get('documents/:id/versions')
  @Requires({ permissions: ['content:write'] })
  @ApiOperation({
    operationId: 'listDocumentVersions',
    summary: 'Archived document versions',
  })
  async listVersions(@Param('id') id: string) {
    const document = await this.admin.getDocument(id);
    return { data: document.versions };
  }

  @Delete('documents/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Requires({ permissions: ['content:delete'] })
  @Audited('content.document.delete', 'Document')
  @ApiOperation({
    operationId: 'adminDeleteDocument',
    summary: 'Soft-delete a document',
  })
  deleteDocument(@Param('id') id: string): Promise<void> {
    return this.admin.deleteDocument(id);
  }

  // ---- Service image ------------------------------------------------------

  @Post('services/:id/image/request-upload')
  @HttpCode(HttpStatus.CREATED)
  @Requires({ permissions: ['content:write'] })
  @Audited('content.service-image.request', 'Service')
  @ApiOperation({
    operationId: 'adminRequestServiceImageUpload',
    summary: 'Presign a service image upload',
  })
  requestServiceImage(
    @Param('id') id: string,
    @Body() body: AdminRequestImageUploadDto,
  ) {
    return this.admin.requestServiceImage(id, body);
  }

  @Post('services/:id/image/confirm')
  @HttpCode(HttpStatus.OK)
  @Requires({ permissions: ['content:write'] })
  @Audited('content.service-image.confirm', 'Service')
  @ApiOperation({
    operationId: 'adminConfirmServiceImage',
    summary: 'Validate and store the uploaded service image',
  })
  confirmServiceImage(@Param('id') id: string): Promise<AdminServiceDto> {
    return this.admin.confirmServiceImage(id);
  }

  @Patch('services/:id/image')
  @Requires({ permissions: ['content:write'] })
  @Audited('content.service-image.update', 'Service')
  @ApiOperation({
    operationId: 'adminUpdateServiceImage',
    summary: 'Update image alt text or decorative flag',
  })
  updateServiceImage(
    @Param('id') id: string,
    @Body() body: AdminUpdateImageDto,
  ): Promise<AdminServiceDto> {
    return this.admin.updateServiceImage(id, body);
  }

  @Delete('services/:id/image')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Requires({ permissions: ['content:write'] })
  @Audited('content.service-image.remove', 'Service')
  @ApiOperation({
    operationId: 'adminRemoveServiceImage',
    summary: 'Delete the service image and its renditions',
  })
  removeServiceImage(@Param('id') id: string): Promise<void> {
    return this.admin.removeServiceImage(id);
  }

  // ---- Staff photo --------------------------------------------------------

  @Post('staff-profiles/:id/photo/request-upload')
  @HttpCode(HttpStatus.CREATED)
  @Requires({ permissions: ['content:write'] })
  @Audited('content.staff-photo.request', 'StaffProfile')
  @ApiOperation({
    operationId: 'adminRequestStaffPhotoUpload',
    summary: 'Presign a staff photo upload',
  })
  requestStaffPhoto(
    @Param('id') id: string,
    @Body() body: AdminRequestImageUploadDto,
  ) {
    return this.admin.requestStaffPhoto(id, body);
  }

  @Post('staff-profiles/:id/photo/confirm')
  @HttpCode(HttpStatus.OK)
  @Requires({ permissions: ['content:write'] })
  @Audited('content.staff-photo.confirm', 'StaffProfile')
  @ApiOperation({
    operationId: 'adminConfirmStaffPhoto',
    summary: 'Validate and store the uploaded staff photo',
  })
  confirmStaffPhoto(@Param('id') id: string): Promise<AdminStaffProfileDto> {
    return this.admin.confirmStaffPhoto(id);
  }

  @Patch('staff-profiles/:id/photo')
  @Requires({ permissions: ['content:write'] })
  @Audited('content.staff-photo.update', 'StaffProfile')
  @ApiOperation({
    operationId: 'adminUpdateStaffPhoto',
    summary: 'Update photo alt text or decorative flag',
  })
  updateStaffPhoto(
    @Param('id') id: string,
    @Body() body: AdminUpdateImageDto,
  ): Promise<AdminStaffProfileDto> {
    return this.admin.updateStaffPhoto(id, body);
  }

  @Delete('staff-profiles/:id/photo')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Requires({ permissions: ['content:write'] })
  @Audited('content.staff-photo.remove', 'StaffProfile')
  @ApiOperation({
    operationId: 'adminRemoveStaffPhoto',
    summary: 'Delete the staff photo and its renditions',
  })
  removeStaffPhoto(@Param('id') id: string): Promise<void> {
    return this.admin.removeStaffPhoto(id);
  }
}
