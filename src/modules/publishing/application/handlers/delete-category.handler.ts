import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { DeleteCategoryCommand } from '../commands/delete-category.command';
import { badRequest, conflict, notFound } from '../errors';
import { CategoryRepository } from '../../infrastructure/repositories/category.repository';

export function usageDetails(
  code: string,
  label: string,
  usage: { total: number; published: number; draft: number; archived: number },
) {
  return [
    { code, issue: `${label} is referenced by ${usage.total} article(s).` },
    { code, issue: `total=${usage.total}` },
    { code, issue: `published=${usage.published}` },
    { code, issue: `draft=${usage.draft}` },
    { code, issue: `archived=${usage.archived}` },
  ];
}

@CommandHandler(DeleteCategoryCommand)
export class DeleteCategoryHandler implements ICommandHandler<DeleteCategoryCommand> {
  constructor(private readonly categories: CategoryRepository) {}

  async execute(command: DeleteCategoryCommand): Promise<void> {
    const id = PrefixedId.tryAnyToUuid(command.id);
    if (!id) throw notFound('Category not found.');
    const existing = await this.categories.findById(id);
    if (!existing) throw notFound('Category not found.');

    if (command.reassignTo !== undefined) {
      const targetId = PrefixedId.tryAnyToUuid(command.reassignTo);
      if (!targetId || targetId === id) {
        throw badRequest('Invalid reassignTo target.');
      }
      const target = await this.categories.findById(targetId);
      if (!target) throw badRequest('Invalid reassignTo target.');
      await this.categories.reassignAndDelete(id, targetId);
      return;
    }

    const usage = await this.categories.usage(id);
    if (usage.total > 0) {
      throw conflict(
        'CATEGORY_IN_USE',
        `Category is used by ${usage.total} article(s); provide reassignTo to delete it.`,
        usageDetails('CATEGORY_IN_USE', 'Category', usage),
      );
    }
    await this.categories.delete(id);
  }
}
