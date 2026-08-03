import bcrypt from "bcryptjs";

const ROUNDS = 12;

export async function hashPassword(password: string) {
  return bcrypt.hash(password, ROUNDS);
}

export async function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

export function validatePassword(password: string): string | null {
  if (password.length < 8) return "Пароль должен быть не короче 8 символов";
  if (!/[A-Za-zА-Яа-я]/.test(password) || !/\d/.test(password)) {
    return "Пароль должен содержать буквы и цифры";
  }
  return null;
}

export function validateUsername(username: string): string | null {
  if (!/^[a-zA-Z0-9_]{3,24}$/.test(username)) {
    return "Юзернейм: 3–24 символа, латиница, цифры или _";
  }
  return null;
}
