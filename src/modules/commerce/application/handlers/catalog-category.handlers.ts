import {
  CommandHandler,
  ICommandHandler,
  QueryHandler,
  IQueryHandler,
} from '@nestjs/cqrs';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { CategoryRepository } from '../../infrastructure/repositories/category.repository';
import {
  CreateProductCategoryCommand,
  DeleteProductCategoryCommand,
  UpdateProductCategoryCommand,
} from '../commands/catalog.commands';
import {
  ListAdminProductCategoriesQuery,
  ListProductCategoriesQuery,
} from '../queries/catalog.queries';
import {
  AdminProductCategoryDto,
  ProductCategoryTreeNodeDto,
} from '../dto/commerce.responses.dto';
import {
  buildAdminCategoryTree,
  buildPublicCategoryTree,
} from '../catalog-tree';
import { slugify } from '../product-shape';
import { badRequest, notFound, stateConflict, unprocessable } from '../errors';

@QueryHandler(ListProductCategoriesQuery)
export class ListProductCategoriesHandler implements IQueryHandler<ListProductCategoriesQuery> {
  constructor(private readonly categories: CategoryRepository) {}

  async execute(
    query: ListProductCategoriesQuery,
  ): Promise<ProductCategoryTreeNodeDto[]> {
    const rows = await this.categories.listPublic();
    const tree = buildPublicCategoryTree(rows);
    return query.hideEmpty ? pruneEmpty(tree) : tree;
  }
}

@QueryHandler(ListAdminProductCategoriesQuery)
export class ListAdminProductCategoriesHandler implements IQueryHandler<ListAdminProductCategoriesQuery> {
  constructor(private readonly categories: CategoryRepository) {}

  async execute(): Promise<AdminProductCategoryDto[]> {
    return buildAdminCategoryTree(await this.categories.listAdmin());
  }
}

@CommandHandler(CreateProductCategoryCommand)
export class CreateProductCategoryHandler implements ICommandHandler<CreateProductCategoryCommand> {
  constructor(private readonly categories: CategoryRepository) {}

  async execute(
    command: CreateProductCategoryCommand,
  ): Promise<AdminProductCategoryDto> {
    const slug = command.input.slug ?? slugify(command.input.name);
    if (!slug) throw badRequest('Category slug is required.');
    if (await this.categories.slugExists(slug)) {
      throw stateConflict(
        'CATEGORY_SLUG_TAKEN',
        'Category slug already exists.',
      );
    }
    const parentId = await this.resolveParent(command.input.parentId);
    const row = await this.categories.create({
      name: command.input.name,
      slug,
      description: command.input.description ?? null,
      parentId,
      sortOrder: command.input.sortOrder ?? 0,
    });
    return buildAdminCategoryTree([
      {
        id: row.id,
        name: row.name,
        slug: row.slug,
        description: row.description,
        parentId: row.parentId,
        sortOrder: row.sortOrder,
        productCount: 0,
      },
    ])[0];
  }

  private async resolveParent(parentId?: string): Promise<string | null> {
    if (!parentId) return null;
    const uuid = PrefixedId.tryAnyToUuid(parentId);
    if (!uuid) throw badRequest('Unknown parent category.');
    const parent = await this.categories.findById(uuid);
    if (!parent) throw badRequest('Unknown parent category.');
    return uuid;
  }
}

@CommandHandler(UpdateProductCategoryCommand)
export class UpdateProductCategoryHandler implements ICommandHandler<UpdateProductCategoryCommand> {
  constructor(private readonly categories: CategoryRepository) {}

  async execute(
    command: UpdateProductCategoryCommand,
  ): Promise<AdminProductCategoryDto> {
    const categoryId = PrefixedId.tryAnyToUuid(command.categoryId);
    if (!categoryId) throw notFound('Category not found.');
    const existing = await this.categories.findById(categoryId);
    if (!existing) throw notFound('Category not found.');

    if (
      command.input.slug &&
      (await this.categories.slugExists(command.input.slug, categoryId))
    ) {
      throw stateConflict(
        'CATEGORY_SLUG_TAKEN',
        'Category slug already exists.',
      );
    }

    let parentId: string | null | undefined;
    if (command.input.parentId !== undefined) {
      if (command.input.parentId === null) {
        parentId = null;
      } else {
        const uuid = PrefixedId.tryAnyToUuid(command.input.parentId);
        if (!uuid) throw badRequest('Unknown parent category.');
        if (uuid === categoryId) {
          throw unprocessable(
            'CATEGORY_CYCLE',
            'A category cannot be its own parent.',
          );
        }
        const parent = await this.categories.findById(uuid);
        if (!parent) throw badRequest('Unknown parent category.');
        const ancestors = await this.categories.ancestorIds(uuid);
        if (ancestors.includes(categoryId)) {
          throw unprocessable(
            'CATEGORY_CYCLE',
            'That parent would create a category cycle.',
          );
        }
        parentId = uuid;
      }
    }

    const row = await this.categories.update(categoryId, {
      ...(command.input.name !== undefined ? { name: command.input.name } : {}),
      ...(command.input.slug !== undefined ? { slug: command.input.slug } : {}),
      ...(command.input.description !== undefined
        ? { description: command.input.description }
        : {}),
      ...(parentId !== undefined ? { parentId } : {}),
      ...(command.input.sortOrder !== undefined
        ? { sortOrder: command.input.sortOrder }
        : {}),
    });
    return buildAdminCategoryTree([
      {
        id: row.id,
        name: row.name,
        slug: row.slug,
        description: row.description,
        parentId: row.parentId,
        sortOrder: row.sortOrder,
        productCount: 0,
      },
    ])[0];
  }
}

@CommandHandler(DeleteProductCategoryCommand)
export class DeleteProductCategoryHandler implements ICommandHandler<DeleteProductCategoryCommand> {
  constructor(private readonly categories: CategoryRepository) {}

  async execute(command: DeleteProductCategoryCommand): Promise<void> {
    const categoryId = PrefixedId.tryAnyToUuid(command.categoryId);
    if (!categoryId) throw notFound('Category not found.');
    const existing = await this.categories.findById(categoryId);
    if (!existing) throw notFound('Category not found.');

    let reassignTo: string | null = null;
    if (command.input.reassignToCategoryId) {
      const uuid = PrefixedId.tryAnyToUuid(command.input.reassignToCategoryId);
      if (!uuid) throw badRequest('Unknown reassign category.');
      if (uuid === categoryId) {
        throw badRequest('Cannot reassign a category to itself.');
      }
      const target = await this.categories.findById(uuid);
      if (!target) throw badRequest('Unknown reassign category.');
      const ancestors = await this.categories.ancestorIds(categoryId);
      if (ancestors.includes(uuid)) {
        throw badRequest('Cannot reassign into a descendant category.');
      }
      reassignTo = uuid;
    }

    if (!reassignTo && (await this.categories.hasDependents(categoryId))) {
      throw stateConflict(
        'CATEGORY_NOT_EMPTY',
        'Move products and child categories before deleting this category.',
      );
    }
    await this.categories.deleteWithReassign(categoryId, reassignTo);
  }
}

function pruneEmpty(
  nodes: ProductCategoryTreeNodeDto[],
): ProductCategoryTreeNodeDto[] {
  return nodes
    .map((node) => ({ ...node, children: pruneEmpty(node.children) }))
    .filter((node) => node.productCount > 0 || node.children.length > 0);
}
