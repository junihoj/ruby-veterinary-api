/** POST /articles/{id}/archive - idempotent archive (unpublishes if published). */
export class ArchiveArticleCommand {
  constructor(public readonly id: string) {}
}
