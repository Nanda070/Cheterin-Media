/** Shared password rules — keep in sync with server `validatePassword`. */

export type PasswordRequirement = {
  id: string;
  label: string;
  test: (password: string) => boolean;
};

export const PASSWORD_REQUIREMENTS: readonly PasswordRequirement[] = [
  {
    id: "length",
    label: "Не короче 8 символов",
    test: (password) => password.length >= 8,
  },
  {
    id: "letter",
    label: "Содержит буквы",
    test: (password) => /[A-Za-zА-Яа-я]/.test(password),
  },
  {
    id: "digit",
    label: "Содержит цифры",
    test: (password) => /\d/.test(password),
  },
] as const;

export function passwordRequirementStatus(password: string) {
  return PASSWORD_REQUIREMENTS.map((req) => ({
    id: req.id,
    label: req.label,
    met: req.test(password),
  }));
}
