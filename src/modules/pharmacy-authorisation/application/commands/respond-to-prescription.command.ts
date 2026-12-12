/** POST /prescriptions/{id}/responses — owner-scoped (M11). */
export class RespondToPrescriptionCommand {
  constructor(
    public readonly prescriptionRequestId: string,
    public readonly ownerUserId: string,
    public readonly body: string,
  ) {}
}
