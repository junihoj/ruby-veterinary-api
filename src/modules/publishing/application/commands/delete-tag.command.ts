/** DELETE /admin/tags/{id}?reassignTo= — delete or reassign tag. */
export class DeleteTagCommand {
  constructor(
    public readonly id: string,
    public readonly reassignTo?: string,
  ) {}
}
