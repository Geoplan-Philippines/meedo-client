export interface MyProfileTeamSummary {
  id: string;
  name: string;
  isLead: boolean;
}

export interface MyProfile {
  userId: string;
  memberId: string;
  name: string;
  email: string;
  image: string | null;
  bio: string | null;
  role: string;
  jobTitle: string | null;
  employeeCode: string | null;
  onboardingCompletedAt: string | null;
  hasPassword: boolean;
  teams: MyProfileTeamSummary[];
}

export interface UpdateMyProfilePayload {
  name?: string;
  bio?: string | null;
  image?: string | null;
}

export interface UpdateMyPasswordPayload {
  currentPassword?: string;
  newPassword: string;
}
