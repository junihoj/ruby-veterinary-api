import { PrefixedId } from '../../../shared/kernel/domain/prefixed-id';
import type {
  AdminProductCategoryDto,
  ProductCategoryTreeNodeDto,
} from './dto/commerce.responses.dto';
import type { CategoryRow } from '../infrastructure/repositories/category.repository';

export function buildAdminCategoryTree(
  rows: CategoryRow[],
): AdminProductCategoryDto[] {
  const byId = new Map<
    string,
    { node: AdminProductCategoryDto; parentId: string | null }
  >();
  for (const row of rows) {
    byId.set(row.id, {
      parentId: row.parentId,
      node: {
        id: PrefixedId.format('productCategory', row.id),
        name: row.name,
        slug: row.slug,
        description: row.description,
        parentId: row.parentId
          ? PrefixedId.format('productCategory', row.parentId)
          : null,
        sortOrder: row.sortOrder,
        productCount: row.productCount,
        children: [],
      },
    });
  }
  const roots: AdminProductCategoryDto[] = [];
  for (const { node, parentId } of byId.values()) {
    if (parentId && byId.has(parentId)) {
      byId.get(parentId)!.node.children.push(node);
    } else {
      roots.push(node);
    }
  }
  sortRecursive(roots);
  return roots;
}

export function buildPublicCategoryTree(
  rows: CategoryRow[],
): ProductCategoryTreeNodeDto[] {
  const byId = new Map<
    string,
    { node: ProductCategoryTreeNodeDto; parentId: string | null }
  >();
  for (const row of rows) {
    byId.set(row.id, {
      parentId: row.parentId,
      node: {
        id: PrefixedId.format('productCategory', row.id),
        name: row.name,
        slug: row.slug,
        sortOrder: row.sortOrder,
        productCount: row.productCount,
        children: [],
      },
    });
  }
  const roots: ProductCategoryTreeNodeDto[] = [];
  for (const { node, parentId } of byId.values()) {
    if (parentId && byId.has(parentId)) {
      byId.get(parentId)!.node.children.push(node);
    } else {
      roots.push(node);
    }
  }
  sortRecursive(roots);
  return roots;
}

function sortRecursive(
  nodes: Array<{
    sortOrder: number;
    name?: string;
    slug?: string;
    children: unknown[];
  }>,
): void {
  nodes.sort(
    (a, b) =>
      a.sortOrder - b.sortOrder ||
      (a.name ?? a.slug ?? '').localeCompare(b.name ?? b.slug ?? ''),
  );
  for (const node of nodes) {
    sortRecursive(
      node.children as Array<{
        sortOrder: number;
        name?: string;
        slug?: string;
        children: unknown[];
      }>,
    );
  }
}
