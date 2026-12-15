import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { ObjectStoragePort } from '../../../../shared/storage/object-storage.port';
import { deleteStoredMedia } from '../../../../shared/storage/image-inspection';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { UnitOfWork } from '../../../../shared/kernel/unit-of-work';
import { DeleteArticleCommand } from '../commands/delete-article.command';
import { conflict, notFound } from '../errors';
import { ArticleRepository } from '../../infrastructure/repositories/article.repository';

@CommandHandler(DeleteArticleCommand)
export class DeleteArticleHandler implements ICommandHandler<DeleteArticleCommand> {
  constructor(
    private readonly articles: ArticleRepository,
    private readonly uow: UnitOfWork,
    private readonly storage: ObjectStoragePort,
  ) {}

  async execute(command: DeleteArticleCommand): Promise<void> {
    const id = PrefixedId.tryAnyToUuid(command.id);
    if (!id) throw notFound('Article not found.');
    const article = await this.articles.findAdminById(id);
    if (!article) throw notFound('Article not found.');
    if (article.publishedAt !== null) {
      throw conflict(
        'ARTICLE_PUBLISHED',
        'Article has been published; archive it instead of deleting.',
      );
    }

    const images = await this.articles.findImagesForDelete(id);
    await this.uow.run((tx) =>
      this.articles.deleteNeverPublishedArticle(id, article.seoMetadataId, tx),
    );

    const keys = images.flatMap((image) => [
      image.objectKey,
      ...renditionKeys(image.renditions),
    ]);
    await deleteStoredMedia(this.storage, keys);
  }
}

function renditionKeys(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry) =>
      typeof entry === 'object' && entry !== null && 'key' in entry
        ? (entry as { key?: unknown }).key
        : null,
    )
    .filter((key): key is string => typeof key === 'string');
}
