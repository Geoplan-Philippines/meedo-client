import { Pipe, PipeTransform } from '@angular/core';

import { AvatarIdentity } from '../../../shared/utils/avatar.utils';
import { TicketAssignee } from '../models/ticket.model';

/** A ticket's assignees, ready for `<app-avatar-stack>`. */
@Pipe({ name: 'assigneeAvatars' })
export class AssigneeAvatarsPipe implements PipeTransform {
  transform(assignees: readonly TicketAssignee[] | null | undefined): AvatarIdentity[] {
    return (assignees ?? []).map(({ member }) => ({
      name: member?.user?.name,
      email: member?.user?.email,
      image: member?.user?.image,
    }));
  }
}
