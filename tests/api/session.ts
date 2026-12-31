let signedInId: string | null = null;

export function signIn(userId: string | null): void {
  signedInId = userId;
}

export function getSession() {
  return signedInId && { user: { id: signedInId, email: `${signedInId}@test.local` } };
}
