/** DELETE /admin/categories/{id}?reassignTo= — delete or reassign category. */
export class DeleteCategoryCommand {
  constructor(
    public readonly id: string,
    public readonly reassignTo?: string,
  ) {}
}
