import { getFirebaseAuth } from "./firebase.js";

export type AuthAdmin = {
  createUser(input: { email: string; displayName: string; password?: string }): Promise<{ uid: string }>;
  setDisabled(uid: string, disabled: boolean): Promise<void>;
  resetLink(email: string): Promise<string>;
};

export function getAuthAdmin(): AuthAdmin {
  const auth = getFirebaseAuth();
  return {
    async createUser(input) {
      const user = await auth.createUser({
        email: input.email,
        displayName: input.displayName,
        password: input.password,
      });
      return { uid: user.uid };
    },
    async setDisabled(uid, disabled) {
      await auth.updateUser(uid, { disabled });
    },
    async resetLink(email) {
      return auth.generatePasswordResetLink(email);
    },
  };
}
