export class UserDeletedEvent {
  constructor(public readonly id: string) {}

  static readonly EVENT = 'user-deleted-event';
}
