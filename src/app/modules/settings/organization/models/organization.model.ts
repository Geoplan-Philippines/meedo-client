export interface OrganizationInfo {
  id: string;
  name: string;
  slug: string;
  logo: string | null;
}

export interface UpdateOrganizationPayload {
  name?: string;
  logo?: string | null;
}
