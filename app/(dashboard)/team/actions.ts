"use server"

const RETIRED = { error: "This page has moved. Use Admin > Users, or the Invitations, Roles and Departments pages once they are available." }

export async function createInvitation(_input: unknown): Promise<{ error: string; link?: undefined }> {
  return RETIRED
}

export async function updateMember(_input: unknown) {
  return RETIRED
}

export async function setMemberActive(_id: unknown, _active: unknown) {
  return RETIRED
}

export async function createDepartment(_name: unknown) {
  return RETIRED
}

export async function renameDepartment(_id: unknown, _name: unknown) {
  return RETIRED
}

export async function deleteDepartment(_id: unknown) {
  return RETIRED
}

export async function setCompanyModule(_module: unknown, _enabled: unknown) {
  return RETIRED
}
