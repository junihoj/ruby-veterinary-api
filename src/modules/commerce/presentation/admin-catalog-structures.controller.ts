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
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Audited } from '../../../shared/cross-cutting/audited.decorator';
import {
  CurrentUser,
  Requires,
} from '../../../shared/cross-cutting/decorators';
import type { AuthUser } from '../../../shared/cross-cutting/decorators';
import {
  CreateCompositeSlotCommand,
  CreateCompositeSlotOptionCommand,
  DeleteCompositeSlotCommand,
  DeleteCompositeSlotOptionCommand,
  DeleteDownloadFileCommand,
  SetGroupedMembersCommand,
  UpdateCompositeSlotCommand,
  UpdateCompositeSlotOptionCommand,
  UpdateDownloadFileCommand,
} from '../application/commands/catalog.commands';
import { CommerceFacadePort } from '../application/facades/commerce-facade-port';
import {
  AdminCreateSlotDto,
  AdminCreateSlotOptionDto,
  AdminSetGroupedMembersDto,
  AdminUpdateDownloadFileDto,
  AdminUpdateSlotDto,
  AdminUpdateSlotOptionDto,
} from '../application/dto/commerce.requests.dto';
import {
  AdminDownloadFileDto,
  ProductDetailDto,
} from '../application/dto/commerce.responses.dto';
import { ListAdminDownloadFilesQuery } from '../application/queries/catalog.queries';

@Controller('admin')
@ApiTags('Catalog')
@ApiBearerAuth()
@Requires({ permissions: ['catalog:write'] })
@InvalidatePublicCache('public:catalog:')
export class AdminCatalogStructuresController {
  constructor(private readonly commerce: CommerceFacadePort) {}

  @Post('products/:id/slots')
  @HttpCode(HttpStatus.CREATED)
  @Audited('catalog.slot.create', 'Product')
  @ApiOperation({
    operationId: 'adminCreateCompositeSlot',
    summary: 'Create a composite slot',
  })
  createSlot(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: AdminCreateSlotDto,
  ): Promise<ProductDetailDto> {
    return this.commerce.createCompositeSlot(
      new CreateCompositeSlotCommand(id, body, user.id),
    );
  }

  @Patch('slots/:id')
  @Audited('catalog.slot.update', 'Product')
  @ApiOperation({
    operationId: 'adminUpdateCompositeSlot',
    summary: 'Update a composite slot',
  })
  updateSlot(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: AdminUpdateSlotDto,
  ): Promise<ProductDetailDto> {
    return this.commerce.updateCompositeSlot(
      new UpdateCompositeSlotCommand(id, body, user.id),
    );
  }

  @Delete('slots/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited('catalog.slot.delete', 'Product')
  @ApiOperation({
    operationId: 'adminDeleteCompositeSlot',
    summary: 'Delete an empty composite slot',
  })
  deleteSlot(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<void> {
    return this.commerce.deleteCompositeSlot(
      new DeleteCompositeSlotCommand(id, user.id),
    );
  }

  @Post('slots/:id/options')
  @HttpCode(HttpStatus.CREATED)
  @Audited('catalog.slot-option.create', 'Product')
  @ApiOperation({
    operationId: 'adminCreateCompositeSlotOption',
    summary: 'Add an option to a composite slot',
  })
  createSlotOption(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: AdminCreateSlotOptionDto,
  ): Promise<ProductDetailDto> {
    return this.commerce.createCompositeSlotOption(
      new CreateCompositeSlotOptionCommand(id, body, user.id),
    );
  }

  @Patch('slot-options/:id')
  @Audited('catalog.slot-option.update', 'Product')
  @ApiOperation({
    operationId: 'adminUpdateCompositeSlotOption',
    summary: 'Update a composite slot option',
  })
  updateSlotOption(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: AdminUpdateSlotOptionDto,
  ): Promise<ProductDetailDto> {
    return this.commerce.updateCompositeSlotOption(
      new UpdateCompositeSlotOptionCommand(id, body, user.id),
    );
  }

  @Delete('slot-options/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited('catalog.slot-option.delete', 'Product')
  @ApiOperation({
    operationId: 'adminDeleteCompositeSlotOption',
    summary: 'Delete a composite slot option',
  })
  deleteSlotOption(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<void> {
    return this.commerce.deleteCompositeSlotOption(
      new DeleteCompositeSlotOptionCommand(id, user.id),
    );
  }

  @Put('products/:id/members')
  @Audited('catalog.grouped-members.set', 'Product')
  @ApiOperation({
    operationId: 'adminSetGroupedMembers',
    summary: 'Replace a grouped product’s ordered members',
  })
  setGroupedMembers(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: AdminSetGroupedMembersDto,
  ): Promise<ProductDetailDto> {
    return this.commerce.setGroupedMembers(
      new SetGroupedMembersCommand(id, body, user.id),
    );
  }

  @Get('products/:id/download-files')
  @ApiOperation({
    operationId: 'listAdminDownloadFiles',
    summary: 'List a product’s active download files',
  })
  listDownloadFiles(@Param('id') id: string): Promise<AdminDownloadFileDto[]> {
    return this.commerce.listAdminDownloadFiles(
      new ListAdminDownloadFilesQuery(id),
    );
  }

  @Patch('download-files/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited('catalog.download-file.update', 'Product')
  @ApiOperation({
    operationId: 'adminUpdateDownloadFile',
    summary: 'Rename or reorder a download file',
  })
  updateDownloadFile(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: AdminUpdateDownloadFileDto,
  ): Promise<void> {
    return this.commerce.updateDownloadFile(
      new UpdateDownloadFileCommand(id, body, user.id),
    );
  }

  @Delete('download-files/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Audited('catalog.download-file.delete', 'Product')
  @ApiOperation({
    operationId: 'adminDeleteDownloadFile',
    summary: 'Soft-delete a download file',
  })
  deleteDownloadFile(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<void> {
    return this.commerce.deleteDownloadFile(
      new DeleteDownloadFileCommand(id, user.id),
    );
  }
}
