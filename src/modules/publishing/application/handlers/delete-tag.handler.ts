import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { DeleteTagCommand } from '../commands/delete-tag.command';
import { badRequest, conflict, notFound } from '../errors';
import { TagRepository } from '../../infrastructure/repositories/tag.repository';
import { usageDetails } from './delete-category.handler';

@CommandHandler(DeleteTagCommand)
export class DeleteTagHandler implements ICommandHandler<DeleteTagCommand> {
  constructor(private readonly tags: TagRepository) {}

  async execute(command: DeleteTagCommand): Promise<void> {
    const id = PrefixedId.tryAnyToUuid(command.id);
    if (!id) throw notFound('Tag not found.');
    const existing = await this.tags.findById(id);
    if (!existing) throw notFound('Tag not found.');

    if (command.reassignTo !== undefined) {
      const targetId = PrefixedId.tryAnyToUuid(command.reassignTo);
      if (!targetId || targetId === id) {
        throw badRequest('Invalid reassignTo target.');
      }
      const target = await this.tags.findById(targetId);
      if (!target) throw badRequest('Invalid reassignTo target.');
      await this.tags.reassignAndDelete(id, targetId);
      return;
    }

    const usage = await this.tags.usage(id);
    if (usage.total > 0) {
      throw conflict(
        'TAG_IN_USE',
        `Tag is used by ${usage.total} article(s); provide reassignTo to delete it.`,
        usageDetails('TAG_IN_USE', 'Tag', usage),
      );
    }
    await this.tags.delete(id);
  }
}
