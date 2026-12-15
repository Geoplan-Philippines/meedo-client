export type OrganizationMemberRole = 'member' | 'admin' | 'owner';
export type InviteMemberRole = 'member' | 'admin';
export type OnboardMemberRole = 'member';

export interface OrganizationMember {
  organizationId: string;
  userId: string;
  role: OrganizationMemberRole;
  createdAt: string;
  id: string;
  user: {
    id: string;
    name: string | null;
    email: string;
    image: string | null;
  };
}

export interface MemberDetails {
  id: string;
  organizationId: string;
  userId: string;
  role: OrganizationMemberRole;
  createdAt: string;
  teamId: string | null;
  /** The member's team, so the edit form can show it without loading every team. */
  team?: { id: string; name: string } | null;
  jobTitle?: string | null;
  bio?: string | null;
  onboardingRequired?: boolean;
  onboardingCompletedAt?: string | null;
  isLead?: boolean;
  user: {
    id: string;
    name: string | null;
    email: string;
    image?: string | null;
    employeeCode: string | null;
    biometricsId: string | null;
  };
}

export interface HikvisionDirectoryUser {
  employeeNo: string;
  name: string;
  userType: string;
  enabled: boolean;
  displayName: string;
}

export interface HikvisionDirectorySnapshot {
  users: HikvisionDirectoryUser[];
  lastSyncedAt: string | null;
}

export interface OnboardMemberPayload {
  name: string;
  email: string;
  password: string;
  /** Required; trimmed and unique across users. */
  employeeCode: string;
  biometricsId?: string;
  teamId?: string;
  role: OnboardMemberRole;
}

export interface UpdateMemberPayload {
  name: string;
  email: string;
  /** Can be changed but not cleared. */
  employeeCode: string;
  biometricsId: string | null;
  teamId: string | null;
  role?: 'admin' | 'member';
  jobTitle?: string | null;
  image?: string | null;
  isLead?: boolean;
  resetOnboarding?: boolean;
}

export interface OnboardMemberResponse {
  user: {
    id: string;
    name: string;
    email: string;
    employeeCode: string | null;
    biometricsId: string | null;
  };
  member: {
    id: string;
    userId: string;
    organizationId: string;
    role: string;
  };
}

export interface InviteMemberPayload {
  email: string;
  role: InviteMemberRole;
  name?: string;
  teamId?: string;
  jobTitle?: string;
}

export interface InviteMemberResponse {
  id: string;
  email: string;
  role: InviteMemberRole;
  status: 'pending' | 'accepted' | 'canceled' | 'expired';
  expiresAt: string;
  acceptUrl: string | null;
  emailSent: boolean;
  emailError?: string;
}

export interface Invitation {
  id: string;
  email: string;
  role: InviteMemberRole;
  status: 'pending' | 'accepted' | 'canceled' | 'expired';
  expiresAt: string;
  createdAt: string;
  inviterId: string;
  organizationId: string;
  teamId: string | null;
  user?: { id: string; name: string; email: string } | null;
}
