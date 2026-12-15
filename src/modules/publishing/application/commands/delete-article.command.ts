/** DELETE /admin/articles/{id} — hard delete a never-published article. */
export class DeleteArticleCommand {
  constructor(public readonly id: string) {}
}
