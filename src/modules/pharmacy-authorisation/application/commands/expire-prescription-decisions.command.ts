/** Housekeeping command: cancel undecided Rx requests past the window (M11). */
export class ExpirePrescriptionDecisionsCommand {
  constructor(public readonly olderThan: Date) {}
}
