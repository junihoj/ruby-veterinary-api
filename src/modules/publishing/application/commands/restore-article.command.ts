/** POST /articles/{id}/restore - archived -> draft; never auto-publishes. */
export class RestoreArticleCommand {
  constructor(public readonly id: string) {}
}
